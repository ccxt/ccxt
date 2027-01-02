import ccxt from '../../../ccxt.js';
import testSharedMethods from '../Exchange/base/test.sharedMethods.js';

function testExtractParams () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    const cases: any[] = [
        [ '/users/{id}', [ 'id' ] ],
        [ '/users/{user_id}/orders/{order_id}', [ 'user_id', 'order_id' ] ],
        [ '/api/health', [] ],
        [ '/api/{resource-name}/{resource-id}', [ 'resource-name', 'resource-id' ] ],
        [ '/v1/{version}/users/{user_id}/profile', [ 'version', 'user_id' ] ],
        [ '', [] ],
        [ '/api/{org}/{repo}/pulls/{pull_number}/comments/{comment_id}', [ 'org', 'repo', 'pull_number', 'comment_id' ] ],
        [ '{start}/middle/{end}', [ 'start', 'end' ] ],
        [ '{a}{b}{c}', [ 'a', 'b', 'c' ] ],
        [ '/api/{my_param_name}', [ 'my_param_name' ] ],
        [ '/api/{x}', [ 'x' ] ],
        [ '/api/v1/users/orders/items', [] ],
    ];
    for (let i = 0; i < cases.length; i++) {
        testSharedMethods.assertDeepEqual (exchange, undefined, 'testExtractParams', exchange.extractParams (cases[i][0]), cases[i][1]);
    }
}

export default testExtractParams;
