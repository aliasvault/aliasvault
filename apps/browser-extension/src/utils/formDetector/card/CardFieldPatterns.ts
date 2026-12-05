import { type FieldExclusionPatterns, type FieldPatternEntry, mergeEntries } from '@/utils/formDetector/FieldPatterns';

/**
 * Type for card field patterns. These patterns are used to detect individual fields in a payment card form.
 */
export type CardFieldPatterns = {
    cardholder: FieldPatternEntry;
    number: FieldPatternEntry;
    expiry: FieldPatternEntry;
    expiryMonth: FieldPatternEntry;
    expiryYear: FieldPatternEntry;
    cvv: FieldPatternEntry;
}

/**
 * English card field patterns.
 */
export const EnglishCardFieldPatterns: CardFieldPatterns = {
  cardholder: {
    include: { specific: ['cardholder', 'card-holder', 'card_holder', 'card holder', 'nameoncard', 'name-on-card', 'name_on_card', 'name on card', 'name on the card', 'ccname', 'cc-name', 'cc_name', 'cardname', 'card-name', 'card_name', 'card name'] },
    autocomplete: ['cc-name'],
  },
  number: {
    include: { specific: ['cardnumber', 'card-number', 'card_number', 'card number', 'cardnum', 'card-num', 'card_num', 'cardno', 'card-no', 'card_no', 'ccnumber', 'cc-number', 'cc_number', 'ccnum', 'cc-num', 'cc_num', 'creditcard', 'credit-card', 'credit_card', 'credit card'] },
    // An account number ("accnumber") contains "ccnumber". So exclude common account number fields to be sure.
    exclude: ['accnumber', 'acc-number', 'acc_number', 'accnum'],
    autocomplete: ['cc-number'],
  },
  expiry: {
    include: { specific: ['expir', 'expdate', 'exp-date', 'exp_date', 'exp date', 'cardexp', 'card-exp', 'card_exp', 'ccexp', 'cc-exp', 'cc_exp', 'validthru', 'valid-thru', 'valid thru', 'mm/yy', 'mm / yy'] },
    autocomplete: ['cc-exp'],
  },
  expiryMonth: {
    include: { specific: ['expmonth', 'exp-month', 'exp_month', 'exp month', 'expirymonth', 'expiry-month', 'expiry_month', 'expiry month', 'expirationmonth', 'expiration-month', 'expiration_month', 'expiration month', 'cardmonth', 'card-month', 'card_month', 'ccmonth', 'cc-month', 'cc_month'] },
    autocomplete: ['cc-exp-month'],
  },
  expiryYear: {
    include: { specific: ['expyear', 'exp-year', 'exp_year', 'exp year', 'expiryyear', 'expiry-year', 'expiry_year', 'expiry year', 'expirationyear', 'expiration-year', 'expiration_year', 'expiration year', 'cardyear', 'card-year', 'card_year', 'ccyear', 'cc-year', 'cc_year'] },
    autocomplete: ['cc-exp-year'],
  },
  cvv: {
    include: { specific: ['cvv', 'cvc', 'csc', 'cv2', 'securitycode', 'security-code', 'security_code', 'security code', 'cardcode', 'card-code', 'card_code', 'card code', 'card verification', 'verification value', 'verification number'] },
    autocomplete: ['cc-csc'],
  },
};

/**
 * English words that mark a field as some other kind of card or code, so it is never filled with a payment card.
 */
export const EnglishCardFieldExclusionPatterns: FieldExclusionPatterns = [
  'gift', 'giftcard', 'gift-card', 'voucher', 'vouchercode', 'coupon', 'couponcode', 'promo', 'promocode', 'loyalty', 'loyaltycard', 'member', 'membership', 'membernumber'
];

/**
 * Dutch card field patterns.
 */
export const DutchCardFieldPatterns: CardFieldPatterns = {
  cardholder: { include: { specific: ['kaarthouder', 'naam op kaart', 'naam op de kaart'] } },
  number: { include: { specific: ['kaartnummer', 'creditcardnummer'] } },
  expiry: { include: { specific: ['vervaldatum', 'verloopdatum', 'geldig tot', 'mm/jj', 'mm / jj'] } },
  expiryMonth: { include: { specific: ['vervalmaand', 'verval-maand', 'verval_maand', 'verval maand'] } },
  expiryYear: { include: { specific: ['vervaljaar', 'verval-jaar', 'verval_jaar', 'verval jaar'] } },
  cvv: { include: { specific: ['beveiligingscode'] } },
};

/**
 * Dutch words that mark a field as some other kind of card or code.
 */
export const DutchCardFieldExclusionPatterns: FieldExclusionPatterns = [
  'cadeau', 'cadeaukaart', 'cadeaubon', 'kortingscode', 'klantenkaart'
];

/**
 * Combined card field patterns which include all supported languages.
 */
export const CombinedCardFieldPatterns: CardFieldPatterns = {
  cardholder: mergeEntries(EnglishCardFieldPatterns.cardholder, DutchCardFieldPatterns.cardholder),
  number: mergeEntries(EnglishCardFieldPatterns.number, DutchCardFieldPatterns.number),
  expiry: mergeEntries(EnglishCardFieldPatterns.expiry, DutchCardFieldPatterns.expiry),
  expiryMonth: mergeEntries(EnglishCardFieldPatterns.expiryMonth, DutchCardFieldPatterns.expiryMonth),
  expiryYear: mergeEntries(EnglishCardFieldPatterns.expiryYear, DutchCardFieldPatterns.expiryYear),
  cvv: mergeEntries(EnglishCardFieldPatterns.cvv, DutchCardFieldPatterns.cvv),
};

/**
 * Combined card field exclusion patterns from all supported languages.
 */
export const CombinedCardFieldExclusionPatterns: FieldExclusionPatterns = [
  ...new Set([...EnglishCardFieldExclusionPatterns, ...DutchCardFieldExclusionPatterns])
];
