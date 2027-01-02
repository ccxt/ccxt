<?php
echo "Checking PHP Syntax...\nIn case of failure, follow the rules: https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md\n\n";
function on_error($errno, $message, $file, $line) {
    throw new ErrorException("$message in $file on line $line", $errno);
}
set_error_handler('on_error');
include_once 'ccxt.php';
foreach (\ccxt\Exchange::$exchanges as $id) {
    $exchange = '\\ccxt\\' . $id;
    $exchanges[$id] = new $exchange(['verbose' => false]);
}
