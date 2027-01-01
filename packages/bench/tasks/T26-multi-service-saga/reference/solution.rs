#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LineItem { pub item_id: u64, pub qty: u64 }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OutOfStock;
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Declined;
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CarrierDown;

pub trait Inventory {
    fn reserve(&mut self, item_id: u64, qty: u64, trace: &mut Vec<String>) -> Result<u64, OutOfStock>;
    fn release(&mut self, res_id: u64, lifo_step: usize, trace: &mut Vec<String>);
}
pub trait Payment {
    fn charge(&mut self, account_id: u64, cents: u64, trace: &mut Vec<String>) -> Result<u64, Declined>;
    fn refund(&mut self, charge_id: u64, trace: &mut Vec<String>);
}
pub trait Shipping {
    fn schedule(&mut self, order_id: u64, first_res_id: u64, trace: &mut Vec<String>) -> Result<u64, CarrierDown>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SagaError {
    InvalidOrder,
    StockShortage { item_id: u64 },
    PaymentFailed,
    ShippingFailed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OrderReceipt {
    pub order_id: u64,
    pub charge_id: u64,
    pub shipment_id: u64,
    pub total_cents: u64,
    pub reservation_ids: Vec<u64>,
}

fn release_lifo<I: Inventory>(inv: &mut I, ids: &[u64], trace: &mut Vec<String>) {
    for (step, &id) in ids.iter().rev().enumerate() {
        inv.release(id, step, trace);
    }
}

pub fn place_order<I: Inventory, P: Payment, S: Shipping>(
    inv: &mut I,
    pay: &mut P,
    ship: &mut S,
    order_id: u64,
    account_id: u64,
    items: &[LineItem],
    unit_price_cents: u64,
    trace: &mut Vec<String>,
) -> Result<OrderReceipt, SagaError> {
    if items.is_empty() || unit_price_cents == 0 || items.iter().any(|i| i.qty == 0) {
        return Err(SagaError::InvalidOrder);
    }
    let total_cents: u64 = items.iter().map(|i| i.qty * unit_price_cents).sum();
    let mut reserved = Vec::new();
    for item in items {
        match inv.reserve(item.item_id, item.qty, trace) {
            Ok(rid) => reserved.push(rid),
            Err(_) => {
                release_lifo(inv, &reserved, trace);
                return Err(SagaError::StockShortage { item_id: item.item_id });
            }
        }
    }
    let charge_id = match pay.charge(account_id, total_cents, trace) {
        Ok(cid) => cid,
        Err(_) => {
            release_lifo(inv, &reserved, trace);
            return Err(SagaError::PaymentFailed);
        }
    };
    match ship.schedule(order_id, reserved[0], trace) {
        Ok(shipment_id) => Ok(OrderReceipt {
            order_id,
            charge_id,
            shipment_id,
            total_cents,
            reservation_ids: reserved,
        }),
        Err(_) => {
            pay.refund(charge_id, trace);
            release_lifo(inv, &reserved, trace);
            Err(SagaError::ShippingFailed)
        }
    }
}
