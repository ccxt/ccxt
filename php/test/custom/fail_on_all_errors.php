<?php
namespace ccxt;
include_once __DIR__ . '/../../../ccxt.php';

function fail_on_all_errors($errno, $errstr, $errfile, $errline) {
    if (!(error_reporting() & $errno)) {
        return false;
    }
    echo "Error [$errno] $errstr on line $errline in file $errfile\n";
    exit(1);
}

set_error_handler('ccxt\\fail_on_all_errors');
