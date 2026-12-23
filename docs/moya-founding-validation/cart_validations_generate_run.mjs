export function cartValidationsGenerateRun(input) {
  let devices = 0;
  let gifts = 0;
  for (const line of input.cart.lines) {
    const product = line.merchandise.product;
    if (product?.gift) gifts += line.quantity;
    else if (product?.device) devices += line.quantity;
  }
  if (gifts <= devices) return { operations: [] };
  return {
    operations: [{
      validationAdd: {
        errors: [{
          target: '$.cart',
          message: 'Keep one complimentary 12-month Pro card per Moya device. Remove extra cards or add the matching devices.',
        }],
      },
    }],
  };
}
