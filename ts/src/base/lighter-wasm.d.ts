// LighterExchange.loadLighterLibrary installs these WASM globals. Only `var` adds
// properties to `typeof globalThis`, so the calls keep the `globalThis.` prefix
// required by eslint new-cap without a cast at each call site.
/* eslint-disable no-var, no-unused-vars, vars-on-top */
declare global {
    var Go: any;
    var CreateClient: (...args: any[]) => any;
    var CreateAuthToken: (...args: any[]) => any;
    var GenerateAPIKey: (...args: any[]) => any;
    var SignCreateOrder: (...args: any[]) => any;
    var SignCreateGroupedOrders: (...args: any[]) => any;
    var SignCancelOrder: (...args: any[]) => any;
    var SignCancelAllOrders: (...args: any[]) => any;
    var SignModifyOrder: (...args: any[]) => any;
    var SignWithdraw: (...args: any[]) => any;
    var SignCreateSubAccount: (...args: any[]) => any;
    var SignTransfer: (...args: any[]) => any;
    var SignUpdateLeverage: (...args: any[]) => any;
    var SignUpdateMargin: (...args: any[]) => any;
    var SignApproveIntegrator: (...args: any[]) => any;
    var SignChangePubKey: (...args: any[]) => any;
}
/* eslint-enable no-var, no-unused-vars, vars-on-top */

export {};
