//! Every websocket ccxt opens has Nagle's algorithm off: with it on, the kernel holds
//! a small write back until the previous one is acknowledged, a full round trip.
//! The cost: a burst of about 100 or more small messages on one connection can end up to
//! 20 ms later, because its first packets are no longer merged into full ones.
//! The tests read the option from the client's own socket, so no timing is involved.
#![cfg(unix)]

use ccxt_common::order_router::OrderRouter;
use ccxt_common::pro::ws_client::{drop_client, ensure_client};
use ccxt_common::value::Value;
use futures::{SinkExt, StreamExt};
use std::net::SocketAddr;
use std::os::fd::{FromRawFd, OwnedFd, RawFd};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::Message;

/// TCP_NODELAY of this process's open socket whose local address is `local`; panics
/// when there is none. The client keeps its socket private, hence the descriptor scan.
fn nodelay_of(local: SocketAddr) -> bool {
    unsafe extern "C" {
        fn dup(fd: RawFd) -> RawFd;
    }

    std::fs::read_dir("/dev/fd")
        .unwrap()
        .find_map(|entry| {
            let fd = entry.ok()?.file_name().to_str()?.parse().ok()?;
            // Another test can close the descriptor after we list it, so we cannot borrow it.
            // SAFETY: POSIX dup accepts any descriptor number and fails if it is closed.
            let copy = unsafe { dup(fd) };
            if copy < 0 {
                return None;
            }
            // SAFETY: dup returned a new open descriptor owned only by this call.
            let owned = unsafe { OwnedFd::from_raw_fd(copy) };
            let socket = std::net::TcpStream::from(owned);
            // connected sockets only: a non-socket or a listener has no peer address
            (socket.peer_addr().is_ok() && socket.local_addr().ok()? == local).then(|| socket.nodelay().unwrap())
        })
        .expect("the client socket is open")
}

/// Accepts one connection, answers a CONNECT request first when `proxy` is set, then
/// sends one text frame and stays open until the client leaves.
async fn serve_one(listener: TcpListener, proxy: bool, peer: tokio::sync::oneshot::Sender<SocketAddr>) {
    let (mut stream, addr): (TcpStream, _) = listener.accept().await.unwrap();
    if proxy {
        let mut head = Vec::new();
        while !head.ends_with(b"\r\n\r\n") {
            head.push(stream.read_u8().await.unwrap());
        }
        assert!(head.starts_with(b"CONNECT venue.test:80 HTTP/1.1\r\n"));
        stream.write_all(b"HTTP/1.1 200 OK\r\n\r\n").await.unwrap();
    }
    let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
    peer.send(addr).unwrap();
    ws.send(Message::Text("{\"route\":1}".into())).await.unwrap();
    while let Some(Ok(_)) = ws.next().await {}
}

async fn spawn_server(proxy: bool) -> (SocketAddr, tokio::sync::oneshot::Receiver<SocketAddr>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let (tx, rx) = tokio::sync::oneshot::channel();
    tokio::spawn(serve_one(listener, proxy, tx));
    (addr, rx)
}

#[tokio::test]
async fn direct_socket_has_nodelay() {
    let (addr, peer) = spawn_server(false).await;
    let url = format!("ws://{addr}");
    ensure_client(&url, None, false).await.unwrap();
    assert!(nodelay_of(peer.await.unwrap()));
    drop_client(&url);
}

#[tokio::test]
async fn proxied_socket_has_nodelay() {
    let (addr, peer) = spawn_server(true).await;
    let url = "ws://venue.test/nodelay";
    ensure_client(url, Some(format!("http://{addr}")), false).await.unwrap();
    assert!(nodelay_of(peer.await.unwrap()));
    drop_client(url);
}

#[tokio::test]
async fn order_router_stream_has_nodelay() {
    let (addr, mut peer) = spawn_server(false).await;
    let config = Value::from(serde_json::json!({ "baseUrl": format!("http://{addr}") }));
    let params = Value::from(serde_json::json!({ "amountIn": 1 }));
    let router: OrderRouter = OrderRouter::new(&config).unwrap();
    let mut nodelay = None;
    // the socket lives inside watch_route, so it is read while a frame is delivered
    let mut on_route = |_: &Value| {
        nodelay = Some(nodelay_of(peer.try_recv().unwrap()));
        "stop".to_string()
    };
    router.watch_route("BTC", "USDT", &params, &mut on_route).await.unwrap();
    assert_eq!(nodelay, Some(true));
}
