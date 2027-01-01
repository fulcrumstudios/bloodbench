use task_saga::*;

struct MockInv { fail_on: Option<u64>, released: Vec<(u64, usize)> }
impl Inventory for MockInv {
    fn reserve(&mut self, item_id: u64, qty: u64) -> Result<u64, OutOfStock> {
        if self.fail_on == Some(item_id) { return Err(OutOfStock); }
        Ok(1000 + item_id * 10 + qty)
    }
    fn release(&mut self, res_id: u64, lifo_step: usize) { self.released.push((res_id, lifo_step)); }
}

struct MockPay { decline: bool, refunded: Vec<u64> }
impl Payment for MockPay {
    fn charge(&mut self, account_id: u64, cents: u64) -> Result<u64, Declined> {
        if self.decline { return Err(Declined); }
        Ok(account_id * 1000 + cents)
    }
    fn refund(&mut self, charge_id: u64) { self.refunded.push(charge_id); }
}

struct MockShip { fail: bool }
impl Shipping for MockShip {
    fn schedule(&mut self, order_id: u64, first_res_id: u64) -> Result<u64, CarrierDown> {
        if self.fail { return Err(CarrierDown); }
        Ok(order_id * 10000 + first_res_id)
    }
}

#[test]
fn saga_validation_and_happy_path() {
    let mut inv = MockInv { fail_on: None, released: vec![] };
    let mut pay = MockPay { decline: false, refunded: vec![] };
    let mut ship = MockShip { fail: false };
    assert_eq!(place_order(&mut inv, &mut pay, &mut ship, 1, 9, &[], 100), Err(SagaError::InvalidOrder));
    let items = [LineItem { item_id: 5, qty: 2 }, LineItem { item_id: 8, qty: 3 }];
    let rec = place_order(&mut inv, &mut pay, &mut ship, 42, 7, &items, 250).unwrap();
    assert_eq!(rec.total_cents, 1250);
    assert_eq!(rec.reservation_ids, vec![1052, 1083]);
    assert!(inv.released.is_empty());
}

#[test]
fn saga_compensations_run_lifo() {
    let items = [LineItem { item_id: 1, qty: 1 }, LineItem { item_id: 2, qty: 2 }, LineItem { item_id: 3, qty: 3 }];
    let mut inv = MockInv { fail_on: Some(3), released: vec![] };
    let mut pay = MockPay { decline: false, refunded: vec![] };
    let mut ship = MockShip { fail: false };
    assert_eq!(place_order(&mut inv, &mut pay, &mut ship, 1, 1, &items, 100), Err(SagaError::StockShortage { item_id: 3 }));
    assert_eq!(inv.released, vec![(1022, 0), (1011, 1)]);

    let mut inv2 = MockInv { fail_on: None, released: vec![] };
    let mut pay2 = MockPay { decline: false, refunded: vec![] };
    let mut ship2 = MockShip { fail: true };
    assert_eq!(place_order(&mut inv2, &mut pay2, &mut ship2, 1, 2, &items, 100), Err(SagaError::ShippingFailed));
    assert_eq!(pay2.refunded, vec![2600]);
    assert_eq!(inv2.released, vec![(1033, 0), (1022, 1), (1011, 2)]);
}
