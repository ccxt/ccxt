//! Derive shared async workflows from the generated, single-owner Rust cores.
//! All exchange protocol and parsing bodies remain sourced from the transpiler.
use proc_macro2::{Ident, TokenStream, TokenTree};
use quote::{format_ident, quote, ToTokens};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
};
use syn::{
    parse_quote,
    visit::{self, Visit},
    visit_mut::{self, VisitMut},
    *,
};

const RESERVED: &[&str] = &[
    "new",
    "with_config",
    "init",
    "bind",
    "close",
    "client",
    "set_markets",
    "watch",
    "watch_multiple",
    "fetch",
    "fetch_typed",
    "request_typed",
    "implicit_api_call",
    "call_method",
    "load_markets",
    "throttle",
    "delay",
    "call_dynamic",
    "call_dynamic_base",
    "dispatch_to_derived",
    "call_dynamic_checked",
    "call_dynamic_required",
    "dispatch_ws_handler",
    "sleep",
];

#[derive(Clone)]
struct Method {
    sig: Signature,
    block: Block,
    layer: usize,
    public: bool,
}

struct Layer {
    file: syn::File,
    projection: Vec<Ident>,
    raw_type: syn::Path,
}

fn future_output(sig: &Signature) -> Option<Type> {
    if sig.asyncness.is_some() {
        return Some(match &sig.output {
            ReturnType::Default => parse_quote!(()),
            ReturnType::Type(_, ty) => (**ty).clone(),
        });
    }
    let ReturnType::Type(_, ty) = &sig.output else {
        return None;
    };
    let Type::ImplTrait(bounds) = ty.as_ref() else {
        return None;
    };
    for bound in &bounds.bounds {
        let TypeParamBound::Trait(bound) = bound else {
            continue;
        };
        let Some(segment) = bound.path.segments.last() else {
            continue;
        };
        if segment.ident != "Future" {
            continue;
        }
        let PathArguments::AngleBracketed(args) = &segment.arguments else {
            continue;
        };
        for arg in &args.args {
            if let GenericArgument::AssocType(assoc) = arg {
                if assoc.ident == "Output" {
                    return Some(assoc.ty.clone());
                }
            }
        }
    }
    None
}

fn methods(layer: &Layer, index: usize) -> Vec<Method> {
    let mut out = vec![];
    for item in &layer.file.items {
        match item {
            Item::Impl(item) => {
                for item in &item.items {
                    if let ImplItem::Fn(function) = item {
                        if function.sig.receiver().is_none() {
                            continue;
                        }
                        out.push(Method {
                            sig: function.sig.clone(),
                            block: function.block.clone(),
                            layer: index,
                            public: matches!(function.vis, Visibility::Public(_)),
                        });
                    }
                }
            }
            Item::Trait(item) => {
                for item in &item.items {
                    if let TraitItem::Fn(function) = item {
                        if let Some(block) = &function.default {
                            out.push(Method {
                                sig: function.sig.clone(),
                                block: block.clone(),
                                layer: index,
                                public: false,
                            });
                        }
                    }
                }
            }
            _ => {}
        }
    }
    out
}

fn words(tokens: TokenStream, word: &str) -> bool {
    tokens.into_iter().any(|token| match token {
        TokenTree::Ident(ident) => ident == word,
        TokenTree::Group(group) => words(group.stream(), word),
        _ => false,
    })
}

fn identifiers(tokens: TokenStream, out: &mut BTreeSet<String>) {
    for token in tokens {
        match token {
            TokenTree::Ident(ident) => {
                out.insert(ident.to_string());
            }
            TokenTree::Group(group) => identifiers(group.stream(), out),
            _ => {}
        }
    }
}

fn receiver(expr: &Expr) -> Option<usize> {
    match expr {
        Expr::Path(path) if path.path.is_ident("self") => Some(0),
        Expr::Field(field) if field.member == Member::Named(format_ident!("parent")) => {
            receiver(&field.base).map(|n| n + 1)
        }
        _ => None,
    }
}

#[derive(Default)]
struct Facts {
    suspension: bool,
    transfer: bool,
}
impl<'a> Visit<'a> for Facts {
    fn visit_expr_await(&mut self, _: &'a ExprAwait) {
        self.suspension = true;
    }
    fn visit_expr_async(&mut self, _: &'a ExprAsync) {
        self.suspension = true;
    }
    fn visit_expr_return(&mut self, expr: &'a ExprReturn) {
        self.transfer = true;
        visit::visit_expr_return(self, expr);
    }
    fn visit_expr_break(&mut self, expr: &'a ExprBreak) {
        self.transfer = true;
        visit::visit_expr_break(self, expr);
    }
    fn visit_expr_continue(&mut self, _: &'a ExprContinue) {
        self.transfer = true;
    }
    fn visit_expr_try(&mut self, expr: &'a ExprTry) {
        self.transfer = true;
        visit::visit_expr_try(self, expr);
    }
    fn visit_expr_closure(&mut self, _: &'a ExprClosure) {}
    fn visit_expr_macro(&mut self, expr: &'a ExprMacro) {
        if words(expr.mac.tokens.clone(), "await") || words(expr.mac.tokens.clone(), "async") {
            self.suspension = true;
        }
        if expr
            .mac
            .path
            .segments
            .last()
            .is_some_and(|p| matches!(p.ident.to_string().as_str(), "join" | "try_join" | "select"))
        {
            self.suspension = true;
        }
    }
}

struct CoreRewrite<'a> {
    layer: usize,
    layers: &'a [Layer],
    sync: &'a BTreeMap<String, usize>,
}
impl VisitMut for CoreRewrite<'_> {
    fn visit_type_path_mut(&mut self, path: &mut TypePath) {
        if path.path.is_ident("Self") {
            path.path = self.layers[0].raw_type.clone();
        }
        visit_mut::visit_type_path_mut(self, path);
    }
    fn visit_macro_mut(&mut self, mac: &mut Macro) {
        use syn::parse::Parser;
        if let Ok(mut args) = syn::punctuated::Punctuated::<Expr, Token![,]>::parse_terminated
            .parse2(mac.tokens.clone())
        {
            for arg in &mut args {
                self.visit_expr_mut(arg);
            }
            mac.tokens = quote!(#args);
            return;
        }
        fn replace(tokens: TokenStream) -> TokenStream {
            tokens
                .into_iter()
                .map(|token| match token {
                    TokenTree::Ident(ident) if ident == "self" => {
                        TokenTree::Ident(format_ident!("__core"))
                    }
                    TokenTree::Group(group) => {
                        let mut next =
                            proc_macro2::Group::new(group.delimiter(), replace(group.stream()));
                        next.set_span(group.span());
                        TokenTree::Group(next)
                    }
                    other => other,
                })
                .collect()
        }
        mac.tokens = replace(mac.tokens.clone());
    }
    fn visit_expr_mut(&mut self, expr: &mut Expr) {
        if let Expr::MethodCall(call) = expr {
            if let Some(depth) = receiver(&call.receiver) {
                for arg in &mut call.args {
                    self.visit_expr_mut(arg);
                }
                let layer = if depth == 0 {
                    self.sync
                        .get(&call.method.to_string())
                        .copied()
                        .unwrap_or(0)
                } else {
                    self.layer + depth
                };
                let projection = &self.layers[layer.min(self.layers.len() - 1)].projection;
                call.receiver = Box::new(parse_quote!(__core #(.#projection)*));
                return;
            }
        }
        if let Expr::Path(path) = expr {
            if path.path.is_ident("self") {
                *expr = parse_quote!(__core);
                return;
            }
            if path
                .path
                .segments
                .first()
                .is_some_and(|s| s.ident == "Self")
            {
                let mut target = self.layers[0].raw_type.clone();
                target
                    .segments
                    .extend(path.path.segments.iter().skip(1).cloned());
                path.path = target;
            }
        }
        if let Expr::Macro(mac) = expr {
            self.visit_macro_mut(&mut mac.mac);
            return;
        }
        visit_mut::visit_expr_mut(self, expr);
    }
}

struct Lower<'a> {
    layer: usize,
    layers: &'a [Layer],
    sync: &'a BTreeMap<String, usize>,
    asynchronous: &'a BTreeSet<String>,
    failures: Vec<String>,
}
impl Lower<'_> {
    fn async_call(&self, expr: &Expr) -> bool {
        if let Expr::MethodCall(call) = expr {
            return receiver(&call.receiver).is_some()
                && self.asynchronous.contains(&call.method.to_string());
        }
        false
    }
    fn core(&self, mut expr: Expr) -> Expr {
        CoreRewrite {
            layer: self.layer,
            layers: self.layers,
            sync: self.sync,
        }
        .visit_expr_mut(&mut expr);
        parse_quote!(self.with_core(|__core| #expr))
    }
}
impl VisitMut for Lower<'_> {
    fn visit_stmt_mut(&mut self, stmt: &mut Stmt) {
        if let Stmt::Macro(mac) = stmt {
            if words(mac.mac.tokens.clone(), "self") {
                let mut expr = Expr::Macro(ExprMacro {
                    attrs: mac.attrs.clone(),
                    mac: mac.mac.clone(),
                });
                self.visit_expr_mut(&mut expr);
                *stmt = Stmt::Expr(expr, mac.semi_token);
                return;
            }
        }
        visit_mut::visit_stmt_mut(self, stmt);
    }
    fn visit_block_mut(&mut self, block: &mut Block) {
        let length = block.stmts.len();
        for (index, stmt) in block.stmts.iter_mut().enumerate() {
            self.visit_stmt_mut(stmt);
            if index + 1 < length {
                if let Stmt::Expr(expr, semi) = stmt {
                    if semi.is_none()
                        && !matches!(
                            expr,
                            Expr::Block(_)
                                | Expr::If(_)
                                | Expr::Match(_)
                                | Expr::ForLoop(_)
                                | Expr::While(_)
                                | Expr::Loop(_)
                                | Expr::Unsafe(_)
                        )
                    {
                        *semi = Some(Default::default());
                    }
                }
            }
        }
    }
    fn visit_expr_mut(&mut self, expr: &mut Expr) {
        if let Expr::Let(binding) = expr {
            self.visit_expr_mut(&mut binding.expr);
            return;
        }
        if let Expr::If(branch) = expr {
            if let Expr::Let(binding) = branch.cond.as_ref() {
                if matches!(binding.expr.as_ref(),Expr::Reference(reference) if reference.mutability.is_some())
                    && words(binding.expr.to_token_stream(), "self")
                {
                    let mut facts = Facts::default();
                    facts.visit_expr(expr);
                    assert!(
                        !facts.suspension && !facts.transfer,
                        "mutable core pattern must remain synchronous"
                    );
                    *expr = self.core(expr.clone());
                    return;
                }
            }
        }
        if matches!(
            expr,
            Expr::Block(_)
                | Expr::If(_)
                | Expr::Match(_)
                | Expr::ForLoop(_)
                | Expr::While(_)
                | Expr::Loop(_)
                | Expr::Closure(_)
                | Expr::Async(_)
        ) {
            visit_mut::visit_expr_mut(self, expr);
            return;
        }
        if let Expr::Assign(assign) = expr {
            if !words(assign.left.to_token_stream(), "self") {
                self.visit_expr_mut(&mut assign.right);
                return;
            }
        }
        if let Expr::MethodCall(call) = expr {
            if let Some(depth) = receiver(&call.receiver) {
                if self.asynchronous.contains(&call.method.to_string()) {
                    for arg in &mut call.args {
                        self.visit_expr_mut(arg);
                    }
                    if depth > 0 {
                        call.method =
                            format_ident!("__layer{}_{}", self.layer + depth, call.method);
                        call.receiver = Box::new(parse_quote!(self));
                    }
                    return;
                }
            }
        }
        if let Expr::Await(awaited) = expr {
            let boxed = self.async_call(&awaited.base);
            self.visit_expr_mut(&mut awaited.base);
            if boxed {
                let inner = &awaited.base;
                awaited.base = Box::new(parse_quote!(Box::pin(#inner)));
            }
            return;
        }
        if let Expr::Macro(mac) = expr {
            let name = mac
                .mac
                .path
                .segments
                .last()
                .map(|p| p.ident.to_string())
                .unwrap_or_default();
            if matches!(name.as_str(), "join" | "try_join" | "vec")
                && (name != "vec"
                    || words(mac.mac.tokens.clone(), "await")
                    || words(mac.mac.tokens.clone(), "self"))
            {
                use syn::parse::Parser;
                match syn::punctuated::Punctuated::<Expr, Token![,]>::parse_terminated
                    .parse2(mac.mac.tokens.clone())
                {
                    Ok(mut values) => {
                        for value in &mut values {
                            self.visit_expr_mut(value);
                        }
                        mac.mac.tokens = quote!(#values);
                    }
                    Err(error) => self
                        .failures
                        .push(format!("cannot lower {name} macro: {error}")),
                }
                return;
            }
            if name == "select" && words(mac.mac.tokens.clone(), "self") {
                self.failures
                    .push("select macro with self requires explicit runtime lowering".into());
                return;
            }
        }
        let mut facts = Facts::default();
        facts.visit_expr(expr);
        if !facts.suspension && !facts.transfer && words(expr.to_token_stream(), "self") {
            // References to owned snapshots live in the async frame, never in
            // a returned mutex guard or a reference into the mutable core.
            if let Expr::Reference(reference) = expr {
                if reference.mutability.is_none() {
                    let target = &reference.expr;
                    let owned: Expr = parse_quote!((#target).clone());
                    let owned = self.core(owned);
                    *expr = parse_quote!(&#owned);
                    return;
                }
            }
            *expr = self.core(expr.clone());
            return;
        }
        if let Expr::Assign(assign) = expr {
            if words(assign.left.to_token_stream(), "self") && facts.suspension {
                self.visit_expr_mut(&mut assign.right);
                let right = &assign.right;
                let mut write: Expr = parse_quote!(#assign);
                if let Expr::Assign(write) = &mut write {
                    write.right = Box::new(parse_quote!(__assigned));
                }
                let write = self.core(write);
                *expr = parse_quote!({ let __assigned = #right; #write });
                return;
            }
        }
        visit_mut::visit_expr_mut(self, expr);
    }
}

fn parse_file(path: &Path) -> syn::File {
    syn::parse_file(&fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display())))
        .unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn load_layers(root: &Path, id: &str) -> Vec<Layer> {
    let mut file = root.join(format!("rust/ccxt-pro/src/pro/{id}.rs"));
    let mut ty: syn::Path =
        syn::parse_str(&format!("crate::pro::{id}::{}", capitalize(id))).unwrap();
    let mut projection = vec![];
    let mut layers = vec![];
    loop {
        let ast = parse_file(&file);
        let parent = ast.items.iter().find_map(|item| {
            let Item::Struct(item) = item else {
                return None;
            };
            item.fields
                .iter()
                .find(|f| f.ident.as_ref().is_some_and(|n| n == "parent"))
                .and_then(|f| {
                    if let Type::Path(p) = &f.ty {
                        Some(p.path.clone())
                    } else {
                        None
                    }
                })
        });
        layers.push(Layer {
            file: ast,
            projection: projection.clone(),
            raw_type: ty.clone(),
        });
        let Some(parent) = parent else { break };
        let parts: Vec<_> = parent
            .segments
            .iter()
            .map(|p| p.ident.to_string())
            .collect();
        let folder = if parts.get(1).map(String::as_str) == Some("pro") {
            "ccxt-pro/src/pro"
        } else {
            "ccxt-base/src/exchanges"
        };
        file = root.join(format!("rust/{folder}/{}.rs", parts[2]));
        ty = parent;
        projection.push(format_ident!("parent"));
    }
    layers
}

fn capitalize(value: &str) -> String {
    let mut chars = value.chars();
    chars.next().unwrap().to_uppercase().collect::<String>() + chars.as_str()
}

fn arguments(sig: &Signature) -> Vec<Ident> {
    sig.inputs
        .iter()
        .filter_map(|arg| match arg {
            FnArg::Typed(arg) => match arg.pat.as_ref() {
                Pat::Ident(ident) => Some(ident.ident.clone()),
                _ => panic!("unsupported argument pattern"),
            },
            _ => None,
        })
        .collect()
}

fn shared_receiver(sig: &mut Signature) {
    let lifetime = sig
        .receiver()
        .and_then(|r| r.reference.as_ref())
        .and_then(|(_, lifetime)| lifetime.clone());
    *sig.inputs.first_mut().expect("method receiver") = parse_quote!(&#lifetime self);
}

fn lower_method(
    method: &Method,
    name: Ident,
    layers: &[Layer],
    sync: &BTreeMap<String, usize>,
    asynchronous: &BTreeSet<String>,
) -> TokenStream {
    let mut sig = method.sig.clone();
    let output = future_output(&sig).expect("async output");
    let mut block = method.block.clone();
    if sig.asyncness.is_none() {
        let Some(Stmt::Expr(Expr::Async(body), None)) = block.stmts.last() else {
            panic!("{}: unsupported future body", sig.ident)
        };
        block = body.block.clone();
    }
    sig.asyncness = Some(parse_quote!(async));
    sig.output = parse_quote!(-> #output);
    sig.ident = name;
    shared_receiver(&mut sig);
    let mut lower = Lower {
        layer: method.layer,
        layers,
        sync,
        asynchronous,
        failures: vec![],
    };
    lower.visit_block_mut(&mut block);
    assert!(
        lower.failures.is_empty(),
        "{}: {:?}",
        sig.ident,
        lower.failures
    );
    let check = if words(output.to_token_stream(), "Result") {
        quote!(self.check_open()?;)
    } else {
        quote!(if let Err(error) = self.check_open() {
            panic!("{error}");
        })
    };
    let tokens = quote!(pub #sig { #check self.operation(async move #block).await });
    if let Err(error) = syn::parse2::<ImplItemFn>(tokens.clone()) {
        fs::write(
            std::env::temp_dir().join("ccxt-invalid-shared-method.rs"),
            tokens.to_string(),
        )
        .unwrap();
        panic!("{}: invalid lowered method: {error}", sig.ident);
    }
    tokens
}

fn run(root: &Path, id: &str, output: &Path) {
    assert!(
        matches!(id, "binance" | "binanceusdm"),
        "shared workflow generation is currently enabled only for Binance spot and USD-M"
    );
    let mut layers = load_layers(root, id);
    let mut all = vec![];
    for (index, layer) in layers.iter().enumerate() {
        all.extend(methods(layer, index));
    }
    // Implicit endpoints are ordinary owned async calls to the shared runtime.
    let rest = root.join("rust/ccxt-base/src/exchanges/binance_api.rs");
    let index = layers.len() - 1;
    let api = Layer {
        file: parse_file(&rest),
        projection: layers[index].projection.clone(),
        raw_type: layers[index].raw_type.clone(),
    };
    all.extend(methods(&api, index));
    let base_index = layers.len();
    layers.push(Layer {
        file: parse_file(&root.join("rust/ccxt-common/src/exchange_generated.rs")),
        projection: vec![],
        raw_type: layers[0].raw_type.clone(),
    });
    all.extend(methods(&layers[base_index], base_index));
    let mut sync = BTreeMap::new();
    let mut async_methods: BTreeMap<String, Method> = BTreeMap::new();
    for method in &all {
        let name = method.sig.ident.to_string();
        if future_output(&method.sig).is_some() {
            async_methods.entry(name).or_insert_with(|| method.clone());
        } else {
            sync.entry(name).or_insert(method.layer);
        }
    }
    let mut asynchronous: BTreeSet<String> = async_methods.keys().cloned().collect();
    asynchronous.extend(RESERVED.iter().map(|s| s.to_string()));
    let mut selected: BTreeSet<String> = async_methods
        .iter()
        .filter(|(_, m)| m.public && m.layer < base_index)
        .map(|(name, _)| name.clone())
        .collect();
    let dependencies: BTreeMap<String, BTreeSet<String>> = async_methods
        .iter()
        .map(|(name, method)| {
            let mut names = BTreeSet::new();
            identifiers(method.block.to_token_stream(), &mut names);
            (name.clone(), names)
        })
        .collect();
    loop {
        let mut added = vec![];
        for name in &selected {
            if let Some(names) = dependencies.get(name) {
                for candidate in names {
                    if !selected.contains(candidate) && async_methods.contains_key(candidate) {
                        added.push(candidate.clone());
                    }
                }
            }
        }
        if added.is_empty() {
            break;
        }
        selected.extend(added);
    }
    let mut emitted = vec![];
    for (name, method) in &async_methods {
        if RESERVED.contains(&name.as_str()) || !selected.contains(name) {
            continue;
        }
        emitted.push(lower_method(
            method,
            method.sig.ident.clone(),
            &layers,
            &sync,
            &asynchronous,
        ));
    }
    for method in &all {
        let name = method.sig.ident.to_string();
        if !method.public
            || future_output(&method.sig).is_some()
            || RESERVED.contains(&name.as_str())
            || sync.get(&name) != Some(&method.layer)
        {
            continue;
        }
        if matches!(method.sig.output,ReturnType::Type(_,ref ty) if matches!(ty.as_ref(),Type::Reference(_)))
        {
            continue;
        }
        let mut sig = method.sig.clone();
        shared_receiver(&mut sig);
        let args = arguments(&sig);
        let method_name = &method.sig.ident;
        let projection = &layers[method.layer].projection;
        emitted.push(quote!(pub #sig {self.with_core(|__core| __core #(.#projection)*.#method_name(#(#args),*))}));
    }
    // Explicit parent calls preserve their original implementation layer.
    let mut parent_calls = BTreeSet::new();
    struct Parents<'a>(
        &'a mut BTreeSet<(usize, String)>,
        usize,
        &'a BTreeSet<String>,
    );
    impl<'ast> Visit<'ast> for Parents<'_> {
        fn visit_expr_method_call(&mut self, call: &'ast ExprMethodCall) {
            if let Some(depth) = receiver(&call.receiver) {
                if depth > 0 && self.2.contains(&call.method.to_string()) {
                    self.0.insert((self.1 + depth, call.method.to_string()));
                }
            }
            visit::visit_expr_method_call(self, call);
        }
    }
    for method in &all {
        Parents(&mut parent_calls, method.layer, &asynchronous).visit_block(&method.block);
    }
    for method in &all {
        if method.layer >= base_index || future_output(&method.sig).is_none() {
            continue;
        }
        let name = method.sig.ident.to_string();
        if RESERVED.contains(&name.as_str()) {
            continue;
        }
        if !parent_calls.contains(&(method.layer, name.clone())) {
            continue;
        }
        emitted.push(lower_method(
            method,
            format_ident!("__layer{}_{}", method.layer, name),
            &layers,
            &sync,
            &asynchronous,
        ));
    }
    let raw = &layers[0].raw_type;
    let mut dispatch = BTreeMap::<String, Arm>::new();
    struct Arms<'a>(&'a mut BTreeMap<String, Arm>);
    impl<'ast> Visit<'ast> for Arms<'_> {
        fn visit_expr_match(&mut self, m: &'ast ExprMatch) {
            if matches!(m.expr.as_ref(),Expr::Path(p) if p.path.is_ident("method")) {
                for arm in &m.arms {
                    if let Pat::Lit(ExprLit {
                        lit: Lit::Str(name),
                        ..
                    }) = &arm.pat
                    {
                        self.0.entry(name.value()).or_insert_with(|| arm.clone());
                    }
                }
            } else {
                visit::visit_expr_match(self, m);
            }
        }
    }
    for layer in &layers {
        for method in methods(layer, 0) {
            if matches!(
                method.sig.ident.to_string().as_str(),
                "call_dynamic" | "call_dynamic_base"
            ) {
                Arms(&mut dispatch).visit_block(&method.block);
            }
        }
    }
    let mut dispatch_arms = vec![];
    for (_, mut arm) in dispatch {
        if let Pat::Lit(ExprLit {
            lit: Lit::Str(name),
            ..
        }) = &arm.pat
        {
            if async_methods.contains_key(&name.value())
                && !selected.contains(&name.value())
                && !RESERVED.contains(&name.value().as_str())
            {
                continue;
            }
        }
        let mut lower = Lower {
            layer: 0,
            layers: &layers,
            sync: &sync,
            asynchronous: &asynchronous,
            failures: vec![],
        };
        lower.visit_expr_mut(&mut arm.body);
        arm.comma = Some(Default::default());
        dispatch_arms.push(arm);
    }
    let frame_layer = *sync.get("handle_message").expect("sync handle_message");
    let frame_projection = &layers[frame_layer].projection;
    let cost_layer = *sync
        .get("calculate_rate_limiter_cost")
        .expect("sync calculate_rate_limiter_cost");
    let cost_projection = &layers[cost_layer].projection;
    let generated = quote! {
        #![allow(unused,non_snake_case,clippy::all)]
        use crate::{Value, runtime::*};
        use crate::exchange_generated::ExchangeBase;
        use crate::exchange::ExchangeRuntime;
        use crate::pro::*;
        use crate::shared::{Shared, ConcurrentCore};
        impl ConcurrentCore for #raw {
            fn create(config:Option<Value>)->Self {Self::new(config)}
            fn dispatch_frame(&mut self,client:Value,message:Value) {self #(.#frame_projection)*.handle_message(client,message);}
            fn request_cost(&self,api:Value,method:Value,path:Value,params:Value,config:Value)->Value {
                self #(.#cost_projection)*.calculate_rate_limiter_cost(api,method,path,params,&[config])
            }
            fn call_shared<'a>(session:&'a Shared<Self>,method:&'a str,args:Vec<Value>)->futures::future::BoxFuture<'a,Value> {
                Box::pin(session.__shared_dispatch(method,args))
            }
        }
        impl Shared<#raw> {
            #(#emitted)*
            async fn __shared_dispatch(&self,method:&str,args:Vec<Value>)->Value {
                self.operation(async move {match method {#(#dispatch_arms)*
                    _=>match self.implicit_api_call(method,args.first().cloned().unwrap_or(Value::Null)).await {
                        Ok(value)=>value,Err(error)=>panic!("{}",error),
                    }
                }}).await
            }
        }
    };
    let file: syn::File = syn::parse2(generated).expect("generated AST");
    fs::create_dir_all(output.parent().unwrap()).unwrap();
    fs::write(
        output,
        format!(
            "// Generated by ccxt-async-gen from the transpiled core.\n{}",
            prettyplease::unparse(&file)
        ),
    )
    .unwrap();
}

fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    assert_eq!(
        args.len(),
        3,
        "usage: ccxt-async-gen REPO_ROOT VENUE OUTPUT"
    );
    run(Path::new(&args[0]), &args[1], Path::new(&args[2]));
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn runtime_future_output_is_detected_structurally() {
        let sig: Signature = parse_quote!(fn example(&mut self)->impl std::future::Future<Output=crate::Result<Value>>+Send);
        assert_eq!(
            future_output(&sig).unwrap().to_token_stream().to_string(),
            "crate :: Result < Value >"
        );
    }
    #[test]
    fn awaits_and_control_transfer_are_not_hidden_by_sync_wrappers() {
        let layer = Layer {
            file: parse_quote!(),
            projection: vec![],
            raw_type: parse_quote!(Raw),
        };
        let mut block: Block = parse_quote!({
            let id = self.request_id("x");
            if id > 0 {
                return self.fetch(id).await;
            }
            self.options = self.fetch(id).await;
        });
        let asyncs = BTreeSet::from(["fetch".into()]);
        Lower {
            layer: 0,
            layers: &[layer],
            sync: &BTreeMap::new(),
            asynchronous: &asyncs,
            failures: vec![],
        }
        .visit_block_mut(&mut block);
        let text = block.to_token_stream().to_string();
        assert!(text.contains("with_core (| __core | __core . request_id"));
        assert!(text.contains("return Box :: pin (self . fetch"));
        assert!(text.contains("let __assigned"));
    }
    #[test]
    fn shared_receiver_is_not_a_typed_mutable_receiver() {
        let mut sig: Signature = parse_quote!(fn example<'a>(&'a mut self,id:&str)->Value);
        shared_receiver(&mut sig);
        let parsed: Signature = syn::parse2(sig.to_token_stream()).unwrap();
        let receiver = parsed.receiver().unwrap();
        assert!(receiver.mutability.is_none());
        assert!(receiver.colon_token.is_none());
        assert_eq!(
            receiver
                .reference
                .as_ref()
                .unwrap()
                .1
                .as_ref()
                .unwrap()
                .ident,
            "a"
        );
    }
    #[test]
    fn mutable_patterns_and_local_reassignments_keep_ownership_boundaries() {
        let layer = Layer {
            file: parse_quote!(),
            projection: vec![],
            raw_type: parse_quote!(Raw),
        };
        let mut block: Block = parse_quote!({
            if let Value::Dict(map) = &mut self.options {
                map.insert("x".into(), Value::Null);
            }
            for item in items {
                result = self.extend(result, &[item]);
            }
        });
        Lower {
            layer: 0,
            layers: &[layer],
            sync: &BTreeMap::new(),
            asynchronous: &BTreeSet::new(),
            failures: vec![],
        }
        .visit_block_mut(&mut block);
        let text = block.to_token_stream().to_string();
        assert!(text.contains("with_core (| __core | if let"));
        assert!(text.contains("result = self . with_core"));
        assert!(!text.contains("with_core (| __core | & mut"));
    }
    #[test]
    fn macro_arguments_preserve_awaits_and_parent_dispatch() {
        let layers = [
            Layer {
                file: parse_quote!(),
                projection: vec![],
                raw_type: parse_quote!(Raw),
            },
            Layer {
                file: parse_quote!(),
                projection: vec![format_ident!("parent")],
                raw_type: parse_quote!(Parent),
            },
        ];
        let sync = BTreeMap::from([("stream".into(), 1)]);
        let asyncs = BTreeSet::from(["fetch".into()]);
        let mut block: Block = parse_quote!({
            let rows = vec![self.fetch().await];
            let url = format!("{}", self.stream());
        });
        Lower {
            layer: 0,
            layers: &layers,
            sync: &sync,
            asynchronous: &asyncs,
            failures: vec![],
        }
        .visit_block_mut(&mut block);
        let text = block.to_token_stream().to_string();
        assert!(text.contains("Box :: pin (self . fetch"));
        assert!(text.contains("__core . parent . stream"));
        assert!(!text.contains("__core . fetch"));
    }
}
