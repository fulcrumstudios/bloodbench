use task_saga::*;

struct MockInv { fail_on: Option<u64> }
impl Inventory for MockInv {
    fn reserve(&mut self, item_id: u64, qty: u64, trace: &mut Vec<String>) -> Result<u64, OutOfStock> {
        if self.fail_on == Some(item_id) {
            trace.push(format!("oos:{item_id}"));
            return Err(OutOfStock);
        }
        let rid = 1000 + item_id * 10 + qty;
        trace.push(format!("res:{rid}"));
        Ok(rid)
    }
    fn release(&mut self, res_id: u64, lifo_step: usize, trace: &mut Vec<String>) {
        trace.push(format!("rel:{res_id}@{lifo_step}"));
    }
}

struct MockPay { decline: bool }
impl Payment for MockPay {
    fn charge(&mut self, account_id: u64, cents: u64, trace: &mut Vec<String>) -> Result<u64, Declined> {
        if self.decline {
            trace.push(format!("declined:{cents}"));
            return Err(Declined);
        }
        let cid = account_id * 1000 + cents;
        trace.push(format!("chg:{cid}"));
        Ok(cid)
    }
    fn refund(&mut self, charge_id: u64, trace: &mut Vec<String>) {
        trace.push(format!("ref:{charge_id}"));
    }
}

struct MockShip { fail: bool }
impl Shipping for MockShip {
    fn schedule(&mut self, order_id: u64, first_res_id: u64, trace: &mut Vec<String>) -> Result<u64, CarrierDown> {
        if self.fail {
            trace.push(format!("shp_fail:{first_res_id}"));
            return Err(CarrierDown);
        }
        trace.push(format!("shp:{first_res_id}"));
        Ok(order_id * 10000 + first_res_id)
    }
}

#[test]
fn saga_validation_and_happy_path() {
    let mut trace = Vec::new();
    let mut inv = MockInv { fail_on: None };
    let mut pay = MockPay { decline: false };
    let mut ship = MockShip { fail: false };
    assert_eq!(place_order(&mut inv, &mut pay, &mut ship, 1, 9, &[], 100, &mut trace), Err(SagaError::InvalidOrder));
    assert!(trace.is_empty());

    let items = [LineItem { item_id: 5, qty: 2 }, LineItem { item_id: 8, qty: 3 }];
    let rec = place_order(&mut inv, &mut pay, &mut ship, 42, 7, &items, 250, &mut trace).unwrap();
    assert_eq!(rec.total_cents, 1250);
    assert_eq!(rec.reservation_ids, vec![1052, 1083]);
    assert_eq!(trace, vec!["res:1052", "res:1083", "chg:8250", "shp:1052"]);
}

#[test]
fn saga_compensations_enforce_refund_before_lifo_release() {
    let items = [LineItem { item_id: 1, qty: 1 }, LineItem { item_id: 2, qty: 2 }, LineItem { item_id: 3, qty: 3 }];
    let mut trace1 = Vec::new();
    let mut inv = MockInv { fail_on: Some(3) };
    let mut pay = MockPay { decline: false };
    let mut ship = MockShip { fail: false };
    assert_eq!(place_order(&mut inv, &mut pay, &mut ship, 1, 1, &items, 100, &mut trace1), Err(SagaError::StockShortage { item_id: 3 }));
    assert_eq!(trace1, vec!["res:1011", "res:1022", "oos:3", "rel:1022@0", "rel:1011@1"]);

    let mut trace_pay = Vec::new();
    let mut inv_pay = MockInv { fail_on: None };
    let mut pay_dec = MockPay { decline: true };
    let mut ship_ok = MockShip { fail: false };
    assert_eq!(place_order(&mut inv_pay, &mut pay_dec, &mut ship_ok, 1, 2, &items, 100, &mut trace_pay), Err(SagaError::PaymentFailed));
    assert_eq!(
        trace_pay,
        vec!["res:1011", "res:1022", "res:1033", "declined:600", "rel:1033@0", "rel:1022@1", "rel:1011@2"]
    );

    let mut trace2 = Vec::new();
    let mut inv2 = MockInv { fail_on: None };
    let mut pay2 = MockPay { decline: false };
    let mut ship2 = MockShip { fail: true };
    assert_eq!(place_order(&mut inv2, &mut pay2, &mut ship2, 1, 2, &items, 100, &mut trace2), Err(SagaError::ShippingFailed));
    assert_eq!(
        trace2,
        vec!["res:1011", "res:1022", "res:1033", "chg:2600", "shp_fail:1011", "ref:2600", "rel:1033@0", "rel:1022@1", "rel:1011@2"]
    );
}
