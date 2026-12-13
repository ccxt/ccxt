import type { IRExpr, IRMethod, IRStmt } from '../../types.js';

// Only these BaseExchange tables invalidate a shared view on every write.
export const viewedTables = new Set(['markets', 'markets_by_id', 'currencies', 'currencies_by_id']);

// A const binding isn't necessarily read-only. Check every reference (including
// those in nested blocks); an alias, escape, write or unknown consumer needs a
// private snapshot. Checking same-spelled shadows too can only veto a view.
export function readOnlyTable(method: IRMethod, name: string): boolean {
    function check(node: unknown, parent?: IRExpr | IRStmt): boolean {
        if (!node || typeof node !== 'object') return true;
        if (Array.isArray(node)) return node.every(child => check(child, parent));
        const n = node as IRExpr | IRStmt;
        let lhs = n.kind === 'update' ? n.operand : n.kind === 'assign' || n.kind === 'compoundAssign' ? n.target : undefined;
        while (lhs?.kind === 'paren' || lhs?.kind === 'cast') lhs = lhs.expr;
        if (lhs?.kind === 'dictGet' && lhs.target.kind === 'varRef' && lhs.target.name === name) return false;
        if (n.kind === 'varRef' && n.name === name) {
            if (!parent) return false;
            if (parent.kind === 'dictKeys' || parent.kind === 'dictValues' || parent.kind === 'dictLen'
                || parent.kind === 'dictHasKey' || parent.kind === 'dictGet') return parent.target === n;
            if (parent.kind === 'compare') return (parent.left === n ? parent.right : parent.left).kind === 'nullLit';
            return parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === n
                && (parent.method === 'safeDict' || parent.method === 'safeValue');
        }
        return Object.entries(node).every(([key, child]) => key === 'type' || key === 'varType' || key === 'comments'
            || key === 'span' || key === 'calleeSig' || check(child, n));
    }
    return check(method.body);
}

// A single new ticker is often returned by symbol. The table has exactly
// one guarded store and no other users, so build it at its channel type.
export function singleTickerTable(body: IRStmt[], lookup: (name: string) => string | undefined) {
    if (body.length !== 4) return;
    const [table, key, guard, ret] = body;
    if (table?.kind !== 'varDecl' || !table.isConst || table.init?.kind !== 'dictLit' || table.init.entries.length
        || key.kind !== 'varDecl' || !key.isConst || key.init?.kind !== 'methodCall' || key.init.receiver.kind !== 'thisRef'
        || key.init.method !== 'safeString' || key.init.args.length !== 2 || guard.kind !== 'ifStmt' || guard.elseBody
        || guard.thenBody.length !== 1 || ret.kind !== 'returnStmt' || ret.value?.kind !== 'varRef' || ret.value.name !== table.name) return;
    const [row, field] = key.init.args;
    const write = guard.thenBody[0];
    if (row.kind !== 'varRef' || lookup(row.name) !== 'map[string]any' || field.kind !== 'strLit' || field.value !== 'symbol'
        || guard.cond.kind !== 'compare' || guard.cond.op !== 'neq' || guard.cond.left.kind !== 'varRef' || guard.cond.left.name !== key.name
        || guard.cond.right.kind !== 'nullLit' || write.kind !== 'exprStmt' || write.expr.kind !== 'dictSet') return;
    const { target, key: index, value } = write.expr;
    if (target.kind === 'varRef' && target.name === table.name && index.kind === 'varRef' && index.name === key.name
        && value.kind === 'varRef' && value.name === row.name) return { table, cond: guard.cond, symbol: key.name };
}