import { getCliArgValue, argvExchange, argvSymbol, argvMethod } from './tests.helpers.js';
import testMainClass from './tests.js';
import baseTestsInitRest from './base/tests.init.js';
import baseTestsInitWs from '../pro/test/base/tests.init.js';

const isWs = getCliArgValue ('--ws');
const isBaseTests = getCliArgValue ('--baseTests');
const runAll = getCliArgValue ('--all');

async function main () {
    if (isBaseTests) {
        await (isWs ? baseTestsInitWs () : baseTestsInitRest ());
        console.log (isWs ? 'base WS tests passed!' : 'base REST tests passed!');
        if (!runAll) {
            process.exit (0);
        }
    }
    (new testMainClass ()).init (argvExchange, argvSymbol, argvMethod);
}

main ();
