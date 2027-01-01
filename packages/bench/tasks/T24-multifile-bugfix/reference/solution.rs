#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side { Buy, Sell }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Order { pub id: u64, pub side: Side, pub price: u64, pub qty: u64 }
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fill { pub buy_id: u64, pub sell_id: u64, pub price: u64, pub qty: u64 }

pub struct Book {
    bids: Vec<Order>,
    asks: Vec<Order>,
}

pub fn new_book() -> Book {
    Book { bids: vec![], asks: vec![] }
}

pub fn submit(book: &mut Book, order: Order) -> Vec<Fill> {
    let mut fills = Vec::new();
    if order.qty == 0 {
        return fills;
    }
    let mut rem = order.qty;
    match order.side {
        Side::Buy => {
            while rem > 0 {
                let mut best: Option<usize> = None;
                for (i, a) in book.asks.iter().enumerate() {
                    if a.price <= order.price && best.map_or(true, |bi| a.price < book.asks[bi].price) {
                        best = Some(i);
                    }
                }
                let Some(bi) = best else { break };
                let ask = book.asks[bi];
                let traded = rem.min(ask.qty);
                fills.push(Fill { buy_id: order.id, sell_id: ask.id, price: ask.price, qty: traded });
                rem -= traded;
                if ask.qty == traded {
                    book.asks.remove(bi);
                } else {
                    book.asks[bi].qty -= traded;
                }
            }
            if rem > 0 {
                book.bids.push(Order { qty: rem, ..order });
            }
        }
        Side::Sell => {
            while rem > 0 {
                let mut best: Option<usize> = None;
                for (i, bid) in book.bids.iter().enumerate() {
                    if bid.price >= order.price && best.map_or(true, |bi| bid.price > book.bids[bi].price) {
                        best = Some(i);
                    }
                }
                let Some(bi) = best else { break };
                let bid = book.bids[bi];
                let traded = rem.min(bid.qty);
                fills.push(Fill { buy_id: bid.id, sell_id: order.id, price: bid.price, qty: traded });
                rem -= traded;
                if bid.qty == traded {
                    book.bids.remove(bi);
                } else {
                    book.bids[bi].qty -= traded;
                }
            }
            if rem > 0 {
                book.asks.push(Order { qty: rem, ..order });
            }
        }
    }
    fills
}

pub fn resting_count(book: &Book) -> usize {
    book.bids.len() + book.asks.len()
}
