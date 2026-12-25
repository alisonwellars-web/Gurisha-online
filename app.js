/* Gurisha Online MVP — browser client. Uses only the Supabase anon key. */
(() => {
  const cfg = window.GURISHA_CONFIG || {};
  const configured = cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('PASTE_') && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('PASTE_');
  const sb = configured && window.supabase ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const money = (n, c='RWF') => `${Number(n||0).toLocaleString()} ${c}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = msg => { const el=$('#toast'); if(!el) return; el.textContent=msg; el.classList.remove('hidden'); setTimeout(()=>el.classList.add('hidden'),3500); };
  const needConfig = () => { if(!sb){ alert('First add your Supabase project URL and anon public key in config.js.'); return false; } return true; };
  const savedLang = localStorage.getItem('gurisha_lang') || 'en';
  $$('.lang-select').forEach(sel=>{sel.value=savedLang;sel.addEventListener('change',()=>{localStorage.setItem('gurisha_lang',sel.value);$$('.lang-select').forEach(other=>other.value=sel.value);});});
  const homeLang=$('#lang'); if(homeLang){homeLang.value=savedLang;homeLang.addEventListener('change',()=>localStorage.setItem('gurisha_lang',homeLang.value));}

  // Public storefront
  if ($('#products')) {
    let shop=null, products=[], cart=[];
    const slug = new URLSearchParams(location.search).get('shop') || 'hirwa-shop';
    const load = async () => {
      if(!needConfig()) return;
      const {data:s,error} = await sb.from('shops').select('*').eq('slug',slug).eq('is_published',true).maybeSingle();
      if(error || !s){ $('#shop-head').innerHTML='<div><h1>Shop unavailable</h1><p>This shop is not published or the link is incorrect.</p></div>'; $('#products').innerHTML=''; return; }
      shop=s; document.title=`${s.shop_name} — Gurisha Online`;
      $('#shop-head').innerHTML=`<div>${s.logo_url?`<img class="shop-logo" src="${esc(s.logo_url)}" alt="">`:''}<span class="eyebrow">WELCOME TO</span><h1>${esc(s.shop_name)}</h1><p>${esc(s.description||'Discover our products and order from the comfort of your home.')}</p><p class="delivery-note">${esc(s.delivery_message||'Shop with us from home. We deliver anywhere in Rwanda.')}</p></div><div class="shop-contact">${s.whatsapp_number?`<a class="btn btn-light" target="_blank" href="https://wa.me/${encodeURIComponent(s.whatsapp_number.replace(/\D/g,''))}">Chat on WhatsApp</a>`:''}</div>`;
      const {data,error:e}=await sb.from('products').select('*').eq('shop_id',s.id).eq('is_active',true).order('created_at',{ascending:false});
      if(e){$('#products').innerHTML=`<div class="empty">Could not load products: ${esc(e.message)}</div>`;return;}
      products=data||[]; $('#product-count').textContent=`${products.length} items`;
      $('#products').innerHTML=products.length?products.map(p=>`<article class="product-card"><div class="product-photo">${p.image_url?`<img src="${esc(p.image_url)}" alt="${esc(p.product_name)}">`:'<span>Product photo</span>'}</div><div class="product-info"><span class="category">${esc(p.category||'Product')}</span><h3>${esc(p.product_name)}</h3><p>${esc(p.description||'')}</p><div class="product-bottom"><strong>${money(p.price,s.currency||'RWF')}</strong><button class="btn btn-small" data-buy="${p.id}" ${Number(p.stock_quantity)<=0?'disabled':''}>I want to buy</button></div>${Number(p.stock_quantity)<=0?'<small class="muted">Out of stock</small>':''}</div></article>`).join(''):'<div class="empty">No products have been added yet. Please check back soon.</div>';
      $$('[data-buy]').forEach(b=>b.addEventListener('click',()=>{cart=[products.find(p=>p.id===b.dataset.buy)]; $('#checkout-title').textContent=cart[0].product_name; $('#checkout-total').textContent=`Total: ${money(cart[0].price,s.currency||'RWF')}`; $('#checkout').classList.remove('hidden');}));
    };
    $('#close-checkout')?.addEventListener('click',()=>$('#checkout').classList.add('hidden'));
    $('#checkout-form')?.addEventListener('submit',async e=>{e.preventDefault();if(!shop||!cart.length)return;const f=new FormData(e.currentTarget);const payload={p_shop_slug:slug,p_customer_name:f.get('name'),p_customer_phone:f.get('phone'),p_customer_email:f.get('email')||null,p_delivery_address:f.get('address'),p_customer_notes:f.get('notes')||null,p_items:cart.map(p=>({product_id:p.id,quantity:1}))};const btn=$('button[type=submit]',e.currentTarget);btn.disabled=true;btn.textContent='Sending…';const {data,error}=await sb.rpc('gurisha_place_order',payload);btn.disabled=false;btn.textContent='Send order';if(error){toast(error.message);return;}const order=Array.isArray(data)?data[0]:data;if(!order?.order_id||!order?.access_token){toast('Order was created, but the secure order link was not returned. Contact the shop.');return;}const url=new URL('order.html',location.href);url.searchParams.set('order',order.order_id);url.searchParams.set('token',order.access_token);url.searchParams.set('order_number',order.order_number||'');url.searchParams.set('shop_name',shop.shop_name||'');url.searchParams.set('whatsapp',shop.whatsapp_number||'');location.href=url.toString();});
    load();
  }

  // Seller dashboard (email magic-link login; no paid SMS OTP)
  if ($('#login-form')) {
    let user=null, shop=null, products=[];
    const showDash=async()=>{const {data:{user:u}}=await sb.auth.getUser();if(!u)return;user=u;const {data:s,error}=await sb.from('shops').select('*').eq('owner_id',u.id).maybeSingle();if(error||!s){$('#login-message').textContent='Your account is signed in, but no shop is linked to it. Ask the platform administrator to link your seller account.';return;}shop=s;$('#login-panel').classList.add('hidden');$('#dashboard').classList.remove('hidden');$('#signout').classList.remove('hidden');$('#dash-shop-name').textContent=s.shop_name;const link=new URL('shop.html',location.href);link.searchParams.set('shop',s.slug);$('#public-shop-link').href=link.toString();await Promise.all([loadProducts(),loadOrders()]);fillShop();};
    $('#login-form').addEventListener('submit',async e=>{e.preventDefault();if(!needConfig())return;const email=new FormData(e.currentTarget).get('email');$('#login-message').textContent='Sending secure sign-in link…';const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:new URL('seller.html',location.href).toString()}});$('#login-message').textContent=error?error.message:'Check your inbox and open the Gurisha Online sign-in link on this device.';});
    $('#signout').addEventListener('click',async()=>{await sb.auth.signOut();location.reload();});
    if(needConfig()) sb.auth.onAuthStateChange((_event,session)=>{if(session?.user)showDash();});
    if(needConfig()) showDash();
    const loadProducts=async()=>{const {data,error}=await sb.from('products').select('*').eq('shop_id',shop.id).order('created_at',{ascending:false});if(error){$('#seller-products').innerHTML=`<p class="notice">${esc(error.message)}</p>`;return;}products=data||[];$('#seller-products').innerHTML=products.length?products.map(p=>`<div class="seller-row"><div class="mini-photo">${p.image_url?`<img src="${esc(p.image_url)}">`:'▧'}</div><div class="row-main"><b>${esc(p.product_name)}</b><span>${money(p.price,shop.currency)} · Stock ${p.stock_quantity??0} · ${p.is_active?'Active':'Hidden'}</span></div><button class="btn btn-light btn-small" data-edit="${p.id}">Edit</button><button class="btn btn-light btn-small" data-toggle="${p.id}">${p.is_active?'Hide':'Show'}</button></div>`).join(''):'<div class="empty">No products yet. Add your first product.</div>';
      $$('[data-edit]').forEach(b=>b.onclick=()=>editProduct(products.find(p=>p.id===b.dataset.edit)));$$('[data-toggle]').forEach(b=>b.onclick=async()=>{const p=products.find(x=>x.id===b.dataset.toggle);const {error}=await sb.from('products').update({is_active:!p.is_active,updated_at:new Date().toISOString()}).eq('id',p.id).eq('shop_id',shop.id);if(error)toast(error.message);else loadProducts();});
    };
    const editProduct=p=>{const form=$('#product-form');form.classList.remove('hidden');$('#product-form-title').textContent=p?'Edit product':'Add product';for(const k of ['id','product_name','category','price','stock_quantity','description'])form.elements[k].value=p?.[k]??(k==='stock_quantity'?1:'');};
    $('#add-product').onclick=()=>editProduct(null);$('#cancel-product').onclick=()=>$('#product-form').classList.add('hidden');
    $('#product-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);let image_url=null;const file=f.get('photo');if(file?.size){const ext=(file.name.split('.').pop()||'jpg').toLowerCase();const path=`${shop.id}/${crypto.randomUUID()}.${ext}`;const up=await sb.storage.from('product-images').upload(path,file,{upsert:false,contentType:file.type});if(up.error){toast(up.error.message);return;}image_url=sb.storage.from('product-images').getPublicUrl(path).data.publicUrl;}const record={shop_id:shop.id,product_name:f.get('product_name'),category:f.get('category')||null,price:Number(f.get('price')),stock_quantity:Number(f.get('stock_quantity')),description:f.get('description')||null,is_active:true,updated_at:new Date().toISOString()};if(image_url)record.image_url=image_url;const id=f.get('id');const result=id?await sb.from('products').update(record).eq('id',id).eq('shop_id',shop.id):await sb.from('products').insert(record);if(result.error){toast(result.error.message);return;}$('#product-form').classList.add('hidden');e.currentTarget.reset();toast('Product saved.');loadProducts();});
    const loadOrders=async()=>{
      const {data,error}=await sb.from('orders').select('*,order_items(*),payments(*)').eq('shop_id',shop.id).order('created_at',{ascending:false}).limit(100);
      if(error){$('#seller-orders').innerHTML=`<p class="notice">${esc(error.message)}</p>`;return;}
      const rows=data||[];
      $('#stats').innerHTML=[
        ['Products',products.length],
        ['Orders',rows.length],
        ['Awaiting confirmation',rows.filter(o=>o.status==='pending').length],
        ['Payments to review',rows.filter(o=>(o.payments||[]).some(p=>p.status==='pending')).length]
      ].map(([l,v])=>`<div class="stat"><span>${l}</span><b>${v}</b></div>`).join('');
      $('#seller-orders').innerHTML=rows.length?rows.map(o=>{
        const payments=o.payments||[];
        const paid=payments.some(p=>p.status==='verified');
        const pendingPayment=payments.some(p=>p.status==='pending');
        const receiptNo=o.seller_receipt_number||'';
        let stage='';
        if(o.status==='pending') stage='<p class="notice">New order: check stock and confirm whether the item is available.</p>';
        else if(o.status==='confirmed'&&!paid) stage='<p class="notice">Availability confirmed. Waiting for the customer to pay.</p>';
        else if(pendingPayment) stage='<p class="notice">Payment proof received. Please review it below.</p>';
        else if(paid) stage='<p class="notice">Payment verified. You can now prepare and fulfil this order.</p>';
        return `<article class="order-card">
          <div class="order-top"><div><b>${esc(o.order_number)}</b><span>${new Date(o.created_at).toLocaleString()}</span></div><span class="status">${esc(o.status)}</span></div>
          <p><b>${esc(o.customer_name)}</b> · ${esc(o.customer_phone)}<br>${esc(o.delivery_address||'No address')}</p>
          <p class="order-total">${money(o.total_amount,shop.currency)} · ${esc((o.order_items||[]).map(i=>`${i.product_name} × ${i.quantity}`).join(', '))}</p>
          ${stage}
          ${o.status==='pending'?`<div class="order-actions"><button class="btn btn-small" data-confirm-availability="${o.id}">Confirm availability</button><button class="btn btn-light btn-small" data-decline-order="${o.id}">Decline order</button></div>`:''}
          ${payments.map(pay=>`<div class="payment-line"><span>Payment: ${esc(pay.payment_method)} · ${money(pay.amount,shop.currency)} · <b>${esc(pay.status)}</b></span>${pay.proof_url?`<button class="btn btn-light btn-small" data-proof="${esc(pay.proof_url)}">View proof</button>`:''}${pay.status==='pending'?`<button class="btn btn-small" data-verify="${pay.id}" data-order="${o.id}">Approve payment</button><button class="btn btn-light btn-small" data-reject="${pay.id}">Reject proof</button>`:''}</div>`).join('')}
          ${paid?`<div class="form-grid"><label>Receipt number (optional)<input data-receipt-number="${o.id}" value="${esc(receiptNo)}" placeholder="Enter your receipt reference"></label><div class="actions"><button class="btn btn-light btn-small" data-save-receipt="${o.id}">Save receipt number</button><button class="btn btn-light btn-small" data-invoice="${o.id}">${receiptNo?'Print receipt':'Print order receipt'}</button></div></div>`:`<div class="order-actions"><button class="btn btn-light btn-small" data-invoice="${o.id}">Print order summary</button></div>`}
          ${paid&&['processing','ready','dispatched'].includes(o.status)?`<div class="order-actions"><label class="inline-label">Fulfilment status<select data-fulfilment="${o.id}"><option value="processing" ${o.status==='processing'?'selected':''}>Processing</option><option value="ready" ${o.status==='ready'?'selected':''}>Ready for collection</option><option value="dispatched" ${o.status==='dispatched'?'selected':''}>Dispatched</option><option value="completed" ${o.status==='completed'?'selected':''}>Completed</option></select></label></div>`:''}
          ${o.status!=='cancelled'&&o.status!=='completed'?`<div class="order-actions"><button class="btn btn-light btn-small" data-cancel-order="${o.id}">Cancel order</button></div>`:''}
        </article>`;
      }).join(''):'<div class="empty">No orders received yet.</div>';

      $$('[data-confirm-availability]').forEach(b=>b.onclick=async()=>{
        b.disabled=true;
        const {error}=await sb.from('orders').update({status:'confirmed'}).eq('id',b.dataset.confirmAvailability).eq('shop_id',shop.id).eq('status','pending');
        if(error)toast(error.message);else toast('Availability confirmed. The customer can now submit payment proof.');
        loadOrders();
      });
      $$('[data-decline-order]').forEach(b=>b.onclick=async()=>{
        if(!confirm('Decline this order because the item is unavailable?'))return;
        const {error}=await sb.from('orders').update({status:'cancelled'}).eq('id',b.dataset.declineOrder).eq('shop_id',shop.id).eq('status','pending');
        if(error)toast(error.message);else toast('Order declined.');
        loadOrders();
      });
      $$('[data-cancel-order]').forEach(b=>b.onclick=async()=>{
        if(!confirm('Cancel this order?'))return;
        const {error}=await sb.from('orders').update({status:'cancelled'}).eq('id',b.dataset.cancelOrder).eq('shop_id',shop.id);
        if(error)toast(error.message);else toast('Order cancelled.');
        loadOrders();
      });
      $$('[data-fulfilment]').forEach(s=>s.onchange=async()=>{
        const {error}=await sb.from('orders').update({status:s.value}).eq('id',s.dataset.fulfilment).eq('shop_id',shop.id);
        if(error)toast(error.message);else toast('Order progress updated.');
        loadOrders();
      });
      $$('[data-verify]').forEach(b=>b.onclick=async()=>{
        const {error}=await sb.from('payments').update({status:'verified',verified_at:new Date().toISOString()}).eq('id',b.dataset.verify).eq('status','pending');
        if(error){toast(error.message);return;}
        const {error:orderError}=await sb.from('orders').update({status:'processing'}).eq('id',b.dataset.order).eq('shop_id',shop.id).eq('status','confirmed');
        if(orderError)toast(`Payment verified, but order status needs attention: ${orderError.message}`);
        else toast('Payment verified. Order moved to processing.');
        loadOrders();
      });
      $$('[data-reject]').forEach(b=>b.onclick=async()=>{
        const {error}=await sb.from('payments').update({status:'rejected'}).eq('id',b.dataset.reject).eq('status','pending');
        if(error)toast(error.message);else toast('Payment proof rejected. The customer can submit a corrected proof.');
        loadOrders();
      });
      $$('[data-proof]').forEach(b=>b.onclick=async()=>{
        const {data,error}=await sb.storage.from('payment-proofs').createSignedUrl(b.dataset.proof,300);
        if(error)toast(error.message);else window.open(data.signedUrl,'_blank','noopener');
      });
      $$('[data-save-receipt]').forEach(b=>b.onclick=async()=>{
        const input=$(`[data-receipt-number="${b.dataset.saveReceipt}"]`);
        const {error}=await sb.from('orders').update({seller_receipt_number:input.value.trim()||null}).eq('id',b.dataset.saveReceipt).eq('shop_id',shop.id);
        if(error)toast(error.message);else toast('Optional receipt number saved.');
        loadOrders();
      });
      $$('[data-invoice]').forEach(b=>b.onclick=()=>{
        const o=rows.find(x=>x.id===b.dataset.invoice);
        const w=window.open('','_blank');
        if(!w){toast('Please allow pop-ups to print the receipt.');return;}
        const verified=(o.payments||[]).some(p=>p.status==='verified');
        w.document.write(`<html><title>Receipt ${esc(o.order_number)}</title><style>body{font:16px Arial;padding:40px;color:#173c2d}table{width:100%;border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}.muted{color:#666}</style><h1>${esc(shop.shop_name)}</h1><h2>${verified?'Payment receipt':'Order summary'} — ${esc(o.order_number)}</h2><p>Customer: ${esc(o.customer_name)}<br>Phone: ${esc(o.customer_phone)}<br>Address: ${esc(o.delivery_address||'')}</p>${o.seller_receipt_number?`<p><b>Receipt number:</b> ${esc(o.seller_receipt_number)}</p>`:''}<table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>${(o.order_items||[]).map(i=>`<tr><td>${esc(i.product_name)}</td><td>${i.quantity}</td><td>${money(i.unit_price,shop.currency)}</td><td>${money(i.line_total,shop.currency)}</td></tr>`).join('')}</table><h2>Total: ${money(o.total_amount,shop.currency)}</h2><p>Payment status: ${verified?'Verified':'Not yet verified'}</p><p class="muted">Thank you for shopping with ${esc(shop.shop_name)}.</p><script>window.print()<\\/script></html>`);
        w.document.close();
      });
    };
    $('#refresh-orders').onclick=loadOrders;
    const fillShop=()=>{const f=$('#shop-form');for(const k of ['shop_name','whatsapp_number','phone','email','currency','preferred_language','description','delivery_message'])f.elements[k].value=shop[k]??(k==='currency'?'RWF':'');f.elements.free_delivery.checked=!!shop.free_delivery;f.elements.is_published.checked=!!shop.is_published;};
    $('#shop-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const patch={shop_name:f.get('shop_name'),whatsapp_number:f.get('whatsapp_number')||null,phone:f.get('phone')||null,email:f.get('email')||null,currency:f.get('currency'),preferred_language:f.get('preferred_language'),description:f.get('description')||null,delivery_message:f.get('delivery_message')||null,free_delivery:f.has('free_delivery'),is_published:f.has('is_published'),updated_at:new Date().toISOString()};const {data,error}=await sb.from('shops').update(patch).eq('id',shop.id).select().single();if(error)toast(error.message);else{shop=data;fillShop();toast('Shop information saved.');const u=new URL('shop.html',location.href);u.searchParams.set('shop',shop.slug);$('#public-shop-link').href=u.toString();}});
    $$('.tab').forEach(b=>b.onclick=()=>{$$('.tab').forEach(x=>x.classList.toggle('active',x===b));$$('.tab-panel').forEach(p=>p.classList.toggle('hidden',p.id!==b.dataset.tab));});
  }

  // Customer order access, status tracking and payment proof
  if ($('#payment-form')) {
    const params=new URLSearchParams(location.search), orderId=params.get('order'), token=params.get('token');
    const form=$('#payment-form');
    const statusBox=$('#customer-order-status');
    const paymentHeading=$('#payment-heading');
    const paymentMessage=$('#payment-message');
    const refreshButton=$('#refresh-customer-order');
    if(!orderId||!token){$('#order-content').innerHTML='<h1>Order link incomplete</h1><p>Please open the full secure order link sent after checkout.</p>';return;}
    const refreshOrder=async()=>{
      if(!needConfig())return;
      if(statusBox)statusBox.textContent='Checking your order status…';
      const {data,error}=await sb.rpc('gurisha_get_order_status',{p_order_id:orderId,p_access_token:token});
      if(error||!data){
        if(statusBox)statusBox.textContent=error?.message||'Could not retrieve order status. Please refresh this page.';
        form.classList.add('hidden');
        return;
      }
      const paymentStatus=data.payment_status||'not_submitted';
      const labels={pending:'Waiting for seller to confirm item availability',confirmed:'Item availability confirmed — you can now make payment',processing:'Payment verified — your order is being prepared',ready:'Your order is ready for collection',dispatched:'Your order has been dispatched',completed:'Your order is completed',cancelled:'This order was cancelled'};
      if(statusBox){
        statusBox.innerHTML=`<b>Order ${esc(data.order_number||'')}</b><p>${esc(labels[data.order_status]||data.order_status||'Status unavailable')}</p><p>Order status: <b>${esc(data.order_status||'')}</b></p><p>Payment status: <b>${paymentStatus==='verified'?'Verified':paymentStatus==='pending'?'Under review':paymentStatus==='rejected'?'Proof rejected — please submit a corrected proof': 'Not yet submitted'}</b></p>${data.seller_receipt_number?`<p>Seller receipt number: <b>${esc(data.seller_receipt_number)}</b></p>`:''}`;
      }
      const canPay=data.order_status==='confirmed' && paymentStatus!=='verified';
      if(canPay){form.classList.remove('hidden');if(paymentHeading)paymentHeading.textContent=paymentStatus==='rejected'?'Resubmit payment proof':'Submit payment proof';}
      else form.classList.add('hidden');
      if(data.order_status==='cancelled'&&paymentMessage)paymentMessage.textContent='Please contact the shop if you need assistance with this cancelled order.';
      if(paymentStatus==='verified'&&paymentMessage)paymentMessage.textContent='Your payment has been verified. The seller is preparing your order.';
    };
    refreshButton?.addEventListener('click',refreshOrder);
    refreshOrder();
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if(!needConfig())return;
      const f=new FormData(e.currentTarget),file=f.get('proof');
      if(!file?.size){paymentMessage.textContent='Please select your payment receipt.';return;}
      const ext=(file.name.split('.').pop()||'jpg').toLowerCase();
      const path=`${orderId}/${token}/${crypto.randomUUID()}.${ext}`;
      const submit=$('button[type=submit]',form);submit.disabled=true;submit.textContent='Submitting…';
      const up=await sb.storage.from('payment-proofs').upload(path,file,{upsert:false,contentType:file.type});
      if(up.error){paymentMessage.textContent=up.error.message;submit.disabled=false;submit.textContent='Submit payment proof';return;}
      const {error}=await sb.rpc('gurisha_submit_payment_proof',{p_order_id:orderId,p_access_token:token,p_payment_method:f.get('method'),p_amount:Number(f.get('amount')),p_transaction_reference:f.get('reference')||null,p_proof_path:path});
      if(error){await sb.storage.from('payment-proofs').remove([path]);paymentMessage.textContent=error.message;}
      else{paymentMessage.textContent='Payment proof submitted. The seller will review it. You can refresh this page to see updates.';e.currentTarget.reset();}
      submit.disabled=false;submit.textContent='Submit payment proof';
      await refreshOrder();
    });
  }
})();
