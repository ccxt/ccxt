import asyncio
import logging
import os
import socket
import sys
import psutil

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..')))

import ccxt.pro as ccxt

KILL_AFTER = 20

async def tcp_kill_after(seconds):
    await asyncio.sleep(seconds)
    logging.debug('tcp_kill')
    for conn in psutil.Process(os.getpid()).net_connections(kind='tcp'):
        if conn.status == psutil.CONN_ESTABLISHED:
            try:
                sock = socket.fromfd(conn.fd, conn.family, socket.SOCK_STREAM)
                sock.shutdown(socket.SHUT_RDWR)
                sock.close()
                logging.info(f'Connection closed: {conn.laddr.ip}:{conn.laddr.port} -> {conn.raddr.ip}:{conn.raddr.port}')
            except Exception as e:
                logging.error(f'Error closing connection: {e}')

async def test_abnormal_close():
    print('test_abnormal_close')
    received_network_error = False
    ex = ccxt.binance({})
    ex.set_sandbox_mode(True)
    asyncio.create_task(tcp_kill_after(15))
    start_time = ex.seconds()
    while ex.seconds() - start_time <= KILL_AFTER:
        try:
            logging.info('calling watch_trades')
            await ex.watch_trades('BTC/USDT:USDT')
            logging.info('watch_trades returned')
        except ccxt.NetworkError as e:
            logging.info(f'received network error: {e}')
            if received_network_error:
                break
            received_network_error = True
        except Exception as e:
            logging.info(f'received unexpected exception: {e}')
    assert received_network_error, 'Failed to receive network error'
    print('test_abnormal_close between watch calls')
    await ex.watch_trades('BTC/USDT:USDT')
    await tcp_kill_after(1)
    await asyncio.sleep(2)
    await ex.watch_trades('BTC/USDT:USDT')
    await ex.close()

if __name__ == '__main__':
    logging.basicConfig(level=logging.DEBUG)
    asyncio.run(test_abnormal_close())
