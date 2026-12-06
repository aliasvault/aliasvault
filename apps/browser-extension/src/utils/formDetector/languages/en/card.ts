import type { CardFormWords } from '../FormLanguage';

/**
 * English words of payment card forms.
 */
export const card: CardFormWords = {
  fields: {
    cardholder: {
      include: {
        specific: [
          'cardholder', 'card-holder', 'card_holder', 'card holder', 'nameoncard', 'name-on-card', 'name_on_card', 'name on card', 'name on the card',
          'ccname', 'cc-name', 'cc_name', 'cardname', 'card-name', 'card_name', 'card name',
        ],
      },
    },
    number: {
      include: {
        specific: [
          'cardnumber', 'card-number', 'card_number', 'card number', 'cardnum', 'card-num', 'card_num', 'cardno', 'card-no', 'card_no', 'ccnumber',
          'cc-number', 'cc_number', 'ccnum', 'cc-num', 'cc_num', 'creditcard', 'credit-card', 'credit_card', 'credit card',
        ],
      },
      // An account number ("accnumber") contains "ccnumber".
      exclude: ['accnumber', 'acc-number', 'acc_number', 'accnum'],
    },
    expiry: {
      include: {
        specific: [
          'expir', 'expdate', 'exp-date', 'exp_date', 'exp date', 'cardexp', 'card-exp', 'card_exp', 'ccexp', 'cc-exp', 'cc_exp', 'validthru',
          'valid-thru', 'valid thru', 'mm/yy', 'mm / yy',
        ],
      },
    },
    expiryMonth: {
      include: {
        specific: [
          'expmonth', 'exp-month', 'exp_month', 'exp month', 'expirymonth', 'expiry-month', 'expiry_month', 'expiry month', 'expirationmonth',
          'expiration-month', 'expiration_month', 'expiration month', 'cardmonth', 'card-month', 'card_month', 'ccmonth', 'cc-month', 'cc_month',
        ],
      },
    },
    expiryYear: {
      include: {
        specific: [
          'expyear', 'exp-year', 'exp_year', 'exp year', 'expiryyear', 'expiry-year', 'expiry_year', 'expiry year', 'expirationyear',
          'expiration-year', 'expiration_year', 'expiration year', 'cardyear', 'card-year', 'card_year', 'ccyear', 'cc-year', 'cc_year',
        ],
      },
    },
    cvv: {
      include: {
        specific: [
          'cvv', 'cvc', 'csc', 'cv2', 'securitycode', 'security-code', 'security_code', 'security code', 'cardcode', 'card-code', 'card_code',
          'card code', 'card verification', 'verification value', 'verification number',
        ],
      },
    },
  },

  exclusions: [
    'gift', 'giftcard', 'gift-card', 'voucher', 'vouchercode', 'coupon', 'couponcode', 'promo', 'promocode', 'loyalty', 'loyaltycard', 'member',
    'membership', 'membernumber',
  ],
};
