import * as fs from 'fs';
import execSync from 'child_process';
import log from 'ololog';


function run (command: string) {
    log.bright.cyan (command);
    execSync.execSync (command, { 'stdio': 'inherit' });
}

// An exchange class may derive from another (myokx extends okx, binanceusdm extends
// binance). The rust core embeds the parent as `crate::exchanges::<parent>`, so every
// ancestor has to be transpiled too, and before its children.
function withAncestors (ids: string[]): string[] {
    const ordered: string[] = [];
    const visit = (id: string) => {
        if (ordered.indexOf (id) >= 0) {
            return;
        }
        const file = './ts/src/' + id + '.ts';
        if (fs.existsSync (file)) {
            const source = fs.readFileSync (file, 'utf8');
            const match = source.match (/export default class\s+\w+\s+extends\s+(\w+)/);
            if (match !== null) {
                const parent = match[1].replace (/Rest$/, '').toLowerCase ();
                if (parent !== 'exchange' && fs.existsSync ('./ts/src/' + parent + '.ts')) {
                    visit (parent);
                }
            }
        }
        ordered.push (id);
    };
    for (const id of ids) {
        visit (id);
    }
    return ordered;
}

// rust/tests/src/language_specific.rs is hand written (tracked, not generated) and some of
// its tests construct concrete exchanges (binance, myokx, grvt, kraken, ...). A granular
// build keeps only the exchanges it was asked for, so those tests cannot compile here:
// they are stripped, together with their calls and the exchange imports, the same way
// granular-go-build strips test.languageSpecific.go. Scoped runs never push.
function isExchangeType (name: string): boolean {
    return fs.existsSync ('./ts/src/' + name.toLowerCase () + '.ts');
}

function stripExchangeSpecificTests (): void {
    const file = './rust/tests/src/language_specific.rs';
    if (!fs.existsSync (file)) {
        return;
    }
    const lines = fs.readFileSync (file, 'utf8').split ('\n');
    const importLine = /^use\s+ccxt(?:_pro)?::\{([^}]*)\};\s*$/;
    const imported: string[] = [];
    for (const line of lines) {
        const match = line.match (importLine);
        if (match !== null) {
            for (const raw of match[1].split (',')) {
                const name = raw.trim ();
                if (name.length > 0 && isExchangeType (name)) {
                    imported.push (name);
                }
            }
        }
    }
    const usesExchange = (body: string): boolean => {
        for (const match of body.matchAll (/\bccxt(?:_pro)?::([A-Z][A-Za-z0-9]*)/g)) {
            if (isExchangeType (match[1])) {
                return true;
            }
        }
        return imported.some ((name) => new RegExp ('\\b' + name + '::').test (body));
    };
    const fnStart = /^(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/;
    const removed: string[] = [];
    const kept: string[] = [];
    let i = 0;
    while (i < lines.length) {
        const start = lines[i].match (fnStart);
        if (start === null) {
            kept.push (lines[i]);
            i++;
            continue;
        }
        let end = i;
        // a one-line fn closes on its own line; any other ends at the next unindented brace
        while (end < lines.length && lines[end] !== '}' && !(end === i && lines[i].trimEnd ().endsWith ('}'))) {
            end++;
        }
        const body = lines.slice (i, end + 1);
        if (usesExchange (body.join ('\n'))) {
            removed.push (start[1]);
            // the comments documenting the removed test go with it
            while (kept.length > 0 && kept[kept.length - 1].startsWith ('//')) {
                kept.pop ();
            }
        } else {
            kept.push (...body);
        }
        i = end + 1;
    }
    if (removed.length === 0) {
        return;
    }
    const call = new RegExp ('^\\s*(?:' + removed.join ('|') + ')\\s*\\(\\)(?:\\.await)?\\?;\\s*$');
    const output = kept.filter ((line) => {
        if (call.test (line)) {
            return false;
        }
        const match = line.match (importLine);
        return match === null || !match[1].split (',').some ((raw) => isExchangeType (raw.trim ()));
    });
    fs.writeFileSync (file, output.join ('\n'));
    log.green ('Modified: ' + file + ' (removed ' + removed.join (', ') + ')');
}

const prunedFolders = [
    { folder: './rust/ccxt-base/src/exchanges', suffixes: [ '.rs', '_api.rs' ] },
    { folder: './rust/ccxt-pro/src/pro', suffixes: [ '.rs' ] },
];
const handWritten = new Set ([ 'mod.rs', 'cache.rs', 'order_book.rs', 'ws_client.rs' ]);

// Same as granular-go-build: every venue the PR does not need is removed from the
// checkout so `cargo build` only compiles the kept set. The registries (mod.rs, the typed
// aggregators, the Cargo feature lists and the test core registry) are all regenerated
// from the files left on disk afterwards, so nothing dangles. The prediction tier is left
// alone, as in the Go build. Scoped runs never push, so the prune never reaches master.
function pruneExchanges (keep: string[]): void {
    const kept = new Set (keep);
    for (const { folder, suffixes } of prunedFolders) {
        if (!fs.existsSync (folder)) {
            continue;
        }
        for (const file of fs.readdirSync (folder)) {
            if (!file.endsWith ('.rs') || handWritten.has (file)) {
                continue;
            }
            const suffix = suffixes.find ((sfx) => file.endsWith (sfx) && (sfx !== '.rs' || !file.endsWith ('_api.rs')));
            if (suffix === undefined) {
                continue;
            }
            const id = file.slice (0, -suffix.length);
            if (!kept.has (id)) {
                fs.unlinkSync (folder + '/' + file);
                log.red ('Deleted: ' + folder + '/' + file);
            }
        }
    }
}

function main () {
    const args = process.argv.slice (2);
    const split = args.indexOf ('--prediction');
    const positional = (split === -1 ? args : args.slice (0, split)).filter ((arg) => !arg.startsWith ('-'));
    const predictionPositional = (split === -1 ? [] : args.slice (split + 1)).filter ((arg) => !arg.startsWith ('-'));
    if (positional.length < 1 && predictionPositional.length < 1) {
        console.error ('Usage: tsx granular-rust-build.ts <exchange1> <exchange2> ... [--prediction <exchange1> ...]');
        process.exit (1);
    }
    const exchanges = withAncestors ([ ...new Set (positional) ]);
    pruneExchanges (exchanges);
    stripExchangeSpecificTests ();
    const restIds = exchanges.filter ((id) => fs.existsSync ('./ts/src/' + id + '.ts'));
    // one invocation for every id rather than one per exchange: the transpiler builds an
    // in-process registry of the method signatures it has already emitted, and a derived
    // exchange transpiled in a separate process gets the wrong call shape for the methods
    // it inherits (E0308 on binanceusdm -> binance::futures_transfer).
    if (restIds.length > 0) {
        run (`tsx ./build/rustTranspiler.ts ${restIds.join (' ')}`);
    }
    const predictionIds = [ ...new Set (predictionPositional) ]
        .filter ((id) => fs.existsSync ('./ts/src/prediction/' + id + '.ts'));
    if (predictionIds.length > 0) {
        run (`tsx ./build/rustTranspiler.ts --prediction ${predictionIds.join (' ')}`);
    }
    const wsIds = exchanges.filter ((id) => fs.existsSync ('./ts/src/pro/' + id + '.ts'));
    if (wsIds.length > 0) {
        run (`tsx ./build/rustTranspiler.ts --ws ${wsIds.join (' ')}`);
    }
    run ('tsx ./build/rustTranspiler.ts --baseClass');
    run ('tsx ./build/rustTranspiler.ts --modFiles');
    log.bright.green ("Done! You can now build the Rust project with 'cargo build'.");
}

main ();
