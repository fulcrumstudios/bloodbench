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

pub fn place_order<I: Inventory, P: Payment, S: Shipping>(
    _inv: &mut I,
    _pay: &mut P,
    _ship: &mut S,
    _order_id: u64,
    _account_id: u64,
    _items: &[LineItem],
    _unit_price_cents: u64,
    _trace: &mut Vec<String>,
) -> Result<OrderReceipt, SagaError> {
    Err(SagaError::InvalidOrder)
}
