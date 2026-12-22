// Native spellings of this.safeBool / this.safeList. build/ir/lower.ts lowers exactly these to the same typed read:
//   o?.['k'] === true, o?.['k'] !== false (and their negations)
//   Array.isArray (o?.['k']) ? o['k'] : []      (or `: undefined`)

function keyedRead (node, optional) {
    if (node?.type === 'ChainExpression') {
        node = node.expression;
    }
    if (node?.type !== 'MemberExpression' || !node.computed || node.optional !== optional || node.object.type !== 'Identifier' ||
        node.property.type !== 'Literal' || typeof node.property.value !== 'string') {
        return undefined;
    }
    return { 'object': node.object.name, 'key': node.property.value };
}

export function isNativeBool (node) {
    return node?.type === 'BinaryExpression' && (node.operator === '===' || node.operator === '!==') &&
        node.right.type === 'Literal' && typeof node.right.value === 'boolean' && keyedRead (node.left, true) !== undefined;
}

export function isNativeList (node) {
    if (node?.type !== 'ConditionalExpression' || node.test.type !== 'CallExpression' || node.test.arguments.length !== 1) {
        return false;
    }
    const callee = node.test.callee;
    if (callee.type !== 'MemberExpression' || callee.computed || callee.object.type !== 'Identifier' || callee.object.name !== 'Array' || callee.property.name !== 'isArray') {
        return false;
    }
    const tested = keyedRead (node.test.arguments[0], true);
    const taken = keyedRead (node.consequent, false);
    const other = node.alternate;
    return tested !== undefined && taken !== undefined && tested.object === taken.object && tested.key === taken.key &&
        ((other.type === 'ArrayExpression' && other.elements.length === 0) || (other.type === 'Identifier' && other.name === 'undefined'));
}

// a member read that is one of the operands of a native spelling
export function isNativeShapeRead (member) {
    const outer = member.parent.type === 'ChainExpression' ? member.parent : member;
    const parent = outer.parent;
    if (parent.type === 'BinaryExpression') {
        return parent.left === outer && isNativeBool (parent);
    }
    if (parent.type === 'ConditionalExpression') {
        return parent.consequent === outer && isNativeList (parent);
    }
    return parent.type === 'CallExpression' && parent.arguments[0] === outer && parent.parent.type === 'ConditionalExpression' &&
        parent.parent.test === parent && isNativeList (parent.parent);
}
