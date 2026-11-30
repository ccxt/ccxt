//! Owned HTTP boundaries for concurrently driven exchange sessions.
use crate::{exchange::Exchange, exchange_generated::ExchangeBase, ExchangeError, Result, Value};
use indexmap::IndexMap;

pub enum PreparedRequest {
    Mock(Value),
    Wire {
        request: reqwest::RequestBuilder,
        url: String,
        method: String,
        verbose: bool,
    },
}

pub enum HttpResponse {
    Mock(Value),
    Wire {
        url: String,
        method: String,
        status: u16,
        reason: String,
        headers: Value,
        text: String,
        json: Value,
    },
}

pub fn prepare(
    exchange: &mut Exchange,
    url: &str,
    method: &str,
    headers: IndexMap<String, String>,
    body: Option<String>,
) -> Result<PreparedRequest> {
    crate::exchange::timings_add(1, 0, 0);
    exchange.last_request_url = Value::from(url);
    exchange.last_request_headers = Value::Map(
        headers
            .iter()
            .map(|(k, v)| (k.clone(), Value::from(v.clone())))
            .collect(),
    );
    exchange.last_request_body = Value::from(body.clone());
    if let Value::Dict(responses) = &exchange.mock_response_by_url {
        let mut fragments: Vec<_> = responses.keys().collect();
        fragments.sort();
        if let Some(fragment) = fragments
            .iter()
            .find(|fragment| url.contains(fragment.as_str()))
            .or(fragments.first())
        {
            return Ok(PreparedRequest::Mock(
                responses.get(*fragment).cloned().unwrap_or(Value::Null),
            ));
        }
    }
    if !exchange.mock_response.is_null() {
        return Ok(PreparedRequest::Mock(exchange.mock_response.clone()));
    }
    let defined = |v: &Value| matches!(v,Value::Str(s) if !s.is_empty());
    let proxies = [
        defined(&exchange.httpProxy) || defined(&exchange.http_proxy),
        defined(&exchange.httpsProxy) || defined(&exchange.https_proxy),
        defined(&exchange.socksProxy) || defined(&exchange.socks_proxy),
    ];
    if proxies.iter().filter(|value| **value).count() > 1 {
        return Err(ExchangeError::new(
            "InvalidProxySettings",
            "multiple conflicting proxy settings",
        ));
    }
    let client = exchange.http_client().clone();
    let verb = reqwest::Method::from_bytes(method.as_bytes())
        .map_err(|_| ExchangeError::new("BadRequest", "invalid HTTP method"))?;
    let mut request = client.request(verb, url);
    for (key, value) in &exchange.internals.headers {
        request = request.header(key, value);
    }
    for (key, value) in &headers {
        request = request.header(key, value);
    }
    let verbose = exchange.is_verbose();
    if verbose {
        eprintln!("[ccxt] {method} {url}");
        for (key, value) in &exchange.internals.headers {
            eprintln!("[ccxt]   {key}: {value}");
        }
        for (key, value) in &headers {
            eprintln!("[ccxt]   {key}: {value}");
        }
        if let Some(body) = &body {
            eprintln!("[ccxt]   request body: {body}");
        }
    }
    if let Some(body) = body {
        request = request.body(body);
    }
    Ok(PreparedRequest::Wire {
        request,
        url: url.to_owned(),
        method: method.to_owned(),
        verbose,
    })
}

pub async fn execute(request: PreparedRequest) -> Result<HttpResponse> {
    let PreparedRequest::Wire {
        request,
        url,
        method,
        verbose,
    } = request
    else {
        let PreparedRequest::Mock(value) = request else {
            unreachable!()
        };
        return Ok(HttpResponse::Mock(value));
    };
    let http_started = std::time::Instant::now();
    let response = request.send().await?;
    let status = response.status().as_u16();
    let reason = response
        .status()
        .canonical_reason()
        .unwrap_or("")
        .to_owned();
    let headers = Value::Map(
        response
            .headers()
            .keys()
            .map(|key| {
                let value = response
                    .headers()
                    .get_all(key)
                    .iter()
                    .filter_map(|v| v.to_str().ok())
                    .collect::<Vec<_>>()
                    .join(", ");
                (key.as_str().to_owned(), Value::from(value))
            })
            .collect(),
    );
    let text = response.text().await?;
    crate::exchange::timings_add(0, http_started.elapsed().as_nanos() as u64, 0);
    if verbose {
        eprintln!("[ccxt] <- {status} {} bytes", text.len());
        const CAP: usize = 16384;
        if text.len() > CAP {
            let boundary = text
                .char_indices()
                .take_while(|(index, _)| *index < CAP)
                .last()
                .map(|(index, c)| index + c.len_utf8())
                .unwrap_or(0);
            eprintln!(
                "[ccxt]   response body: {}... ({} bytes total)",
                &text[..boundary],
                text.len()
            );
        } else {
            eprintln!("[ccxt]   response body: {text}");
        }
    }
    let json_started = std::time::Instant::now();
    let json = serde_json::from_str::<serde_json::Value>(&text)
        .map(|v| Value::from_json(&v))
        .unwrap_or(Value::Null);
    crate::exchange::timings_add(0, 0, json_started.elapsed().as_nanos() as u64);
    Ok(HttpResponse::Wire {
        url,
        method,
        status,
        reason,
        headers,
        text,
        json,
    })
}

pub fn commit<C: ExchangeBase>(core: &mut C, response: HttpResponse) -> Result<Value> {
    let HttpResponse::Wire {
        url,
        method,
        status,
        reason,
        headers,
        text,
        json,
    } = response
    else {
        let HttpResponse::Mock(value) = response else {
            unreachable!()
        };
        return Ok(value);
    };
    core.last_response_headers = headers.clone();
    let handled = crate::exchange::DerivedExchange::handle_errors(
        core,
        Value::Int(status as i64),
        Value::from(reason.clone()),
        Value::from(url.clone()),
        Value::from(method.clone()),
        headers,
        Value::from(text.clone()),
        json.clone(),
        Value::Null,
        Value::Null,
    );
    if handled.is_null() {
        core.handle_http_status_code(
            Value::Int(status as i64),
            Value::from(reason),
            Value::from(url),
            Value::from(method),
            Value::from(text.clone()),
        );
    }
    if status >= 400 {
        return Err(ExchangeError::new(
            if status == 429 {
                "RateLimitExceeded"
            } else if status >= 500 {
                "ExchangeNotAvailable"
            } else {
                "ExchangeError"
            },
            format!("HTTP {status}: {text}"),
        ));
    }
    if json.is_null() {
        Ok(Value::from(text))
    } else {
        Ok(json)
    }
}
