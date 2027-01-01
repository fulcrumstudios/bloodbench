#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side { Buy, Sell }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Order { pub id: u64, pub side: Side, pub price: u64, pub qty: u64 }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fill { pub buy_id: u64, pub sell_id: u64, pub price: u64, pub qty: u64 }

pub struct Book { _bids: Vec<Order>, _asks: Vec<Order> }
pub fn new_book() -> Book { Book { _bids: vec![], _asks: vec![] } }
pub fn submit(_book: &mut Book, _order: Order) -> Vec<Fill> { vec![] }
pub fn resting_count(_book: &Book) -> usize { 0 }
