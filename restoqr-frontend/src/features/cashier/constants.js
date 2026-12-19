// bKash / Nagad transaction id: the same rule the server applies (models/Payment.js TRX_ID).
export const TRX_ID = /^[A-Z0-9]{8,12}$/;
export const METHODS = ['cash', 'bkash', 'nagad', 'card'];
export const MOBILE_METHODS = ['bkash', 'nagad'];
export const sum = (orders, key) => orders.reduce((n, o) => n + o[key], 0);
