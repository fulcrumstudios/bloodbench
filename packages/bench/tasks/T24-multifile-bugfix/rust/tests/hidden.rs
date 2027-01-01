use task_book::{new_book, resting_count, submit, Fill, Order, Side};

#[test]
fn order_book_matching() {
    let mut b = new_book();
    assert!(submit(&mut b, Order { id: 1, side: Side::Sell, price: 105, qty: 10 }).is_empty());
    assert!(submit(&mut b, Order { id: 2, side: Side::Sell, price: 100, qty: 5 }).is_empty());
    assert!(submit(&mut b, Order { id: 3, side: Side::Sell, price: 100, qty: 8 }).is_empty());
    assert_eq!(resting_count(&b), 3);

    let fills = submit(&mut b, Order { id: 4, side: Side::Buy, price: 105, qty: 15 });
    assert_eq!(
        fills,
        vec![
            Fill { buy_id: 4, sell_id: 2, price: 100, qty: 5 },
            Fill { buy_id: 4, sell_id: 3, price: 100, qty: 8 },
            Fill { buy_id: 4, sell_id: 1, price: 105, qty: 2 },
        ]
    );
    assert_eq!(resting_count(&b), 1);

    assert!(submit(&mut b, Order { id: 5, side: Side::Buy, price: 98, qty: 4 }).is_empty());
    assert!(submit(&mut b, Order { id: 6, side: Side::Buy, price: 102, qty: 6 }).is_empty());
    let s_fills = submit(&mut b, Order { id: 7, side: Side::Sell, price: 99, qty: 10 });
    assert_eq!(s_fills, vec![Fill { buy_id: 6, sell_id: 7, price: 102, qty: 6 }]);
    assert_eq!(resting_count(&b), 3);
}
