// A believable restaurant for local testing (`npm run seed:sample`): a Dhaka restaurant with a real-sized menu,
// twelve tables in three areas, one person per role with their own login, and ten days of trade.
// Everything here is invented: the restaurant, the people, the phone number and the address are not real.
// Prices are integer paisa.

export const SAMPLE = {
  slug: 'padmapar',
  name: 'পদ্মাপাড় রেস্টুরেন্ট',
  vatPercent: 5,
  serviceChargePercent: 10,
  phone: '01700-000000',
  address: 'রোড ১৫, ধানমন্ডি, ঢাকা',
};

export const SAMPLE_PASSWORD = 'Padmapar#2026';

// Email logins (owner, manager, cashier) all use SAMPLE_PASSWORD. Waiters and kitchen sign in with the restaurant
// code and their own PIN. Owner and manager also hold an approval PIN (refunds only, never a login).
export const SAMPLE_STAFF = [
  { role: 'owner', name: 'মোঃ রফিকুল ইসলাম', email: 'owner@padmapar.test', approvalPin: '7788' },
  { role: 'manager', name: 'সাবরিনা আক্তার', email: 'manager@padmapar.test', approvalPin: '5566' },
  { role: 'cashier', name: 'তানভীর হোসেন', email: 'cashier@padmapar.test' },
  { role: 'waiter', name: 'করিম উদ্দিন', pin: '4821' },
  { role: 'waiter', name: 'নাজমা বেগম', pin: '5937' },
  { role: 'waiter', name: 'জাহিদ হাসান', pin: '6074' },
  { role: 'kitchen', name: 'ইউসুফ আলী', pin: '7316' },
  { role: 'kitchen', name: 'মিলন মিয়া', pin: '8152' },
];

export const SAMPLE_TABLES = [
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ label: String(n), section: 'নিচতলা', capacity: n <= 4 ? 4 : 6 })),
  ...[7, 8, 9, 10].map((n) => ({ label: String(n), section: 'ছাদ', capacity: n <= 8 ? 4 : 8 })),
  { label: 'K1', section: 'কেবিন', capacity: 6 },
  { label: 'K2', section: 'কেবিন', capacity: 8 },
];

const v = (name, priceDelta) => ({ name, priceDelta });
// `popular` weights how often the dish is ordered in the generated history (default 1).
export const SAMPLE_MENU = [
  {
    nameBn: 'ভাত ও বিরিয়ানি',
    nameEn: 'Rice & Biryani',
    items: [
      { nameBn: 'সাদা ভাত', nameEn: 'Plain Rice', price: 3000, prepTimeMin: 5, popular: 6 },
      { nameBn: 'ভুনা খিচুড়ি', nameEn: 'Bhuna Khichuri', price: 18000, prepTimeMin: 15, variants: [v('ছোট', -3000), v('বড়', 6000)], popular: 3 },
      { nameBn: 'কাচ্চি বিরিয়ানি', nameEn: 'Kacchi Biryani', price: 28000, prepTimeMin: 20, variants: [v('হাফ', 0), v('ফুল', 16000)], tags: ['জনপ্রিয়'], descriptionBn: 'খাসির মাংস, বাসমতি চাল, আলুবোখারা', popular: 8 },
      { nameBn: 'মোরগ পোলাও', nameEn: 'Morog Polao', price: 22000, prepTimeMin: 20, popular: 3 },
      { nameBn: 'তেহারি', nameEn: 'Tehari', price: 20000, prepTimeMin: 15, popular: 2 },
    ],
  },
  {
    nameBn: 'মাছ',
    nameEn: 'Fish',
    items: [
      { nameBn: 'ইলিশ ভাজা', nameEn: 'Fried Hilsa', price: 28000, prepTimeMin: 15, tags: ['জনপ্রিয়'], popular: 5 },
      { nameBn: 'ইলিশ ভাপা', nameEn: 'Steamed Hilsa', price: 32000, prepTimeMin: 25, isAvailable: false, descriptionBn: 'সরষে বাটা দিয়ে', popular: 0 },
      { nameBn: 'রুই মাছের কালিয়া', nameEn: 'Rui Kalia', price: 22000, prepTimeMin: 20, popular: 2 },
      { nameBn: 'চিংড়ি মালাইকারি', nameEn: 'Prawn Malaikari', price: 42000, prepTimeMin: 25, popular: 2 },
      { nameBn: 'পাবদা ঝোল', nameEn: 'Pabda Jhol', price: 26000, prepTimeMin: 20, popular: 1 },
      { nameBn: 'কই ভুনা', nameEn: 'Koi Bhuna', price: 24000, prepTimeMin: 20, popular: 1 },
    ],
  },
  {
    nameBn: 'মাংস',
    nameEn: 'Meat',
    items: [
      { nameBn: 'গরুর ভুনা', nameEn: 'Beef Bhuna', price: 26000, prepTimeMin: 20, popular: 5 },
      { nameBn: 'খাসির রেজালা', nameEn: 'Khashi Rezala', price: 34000, prepTimeMin: 25, popular: 3 },
      { nameBn: 'মুরগির রোস্ট', nameEn: 'Chicken Roast', price: 16000, prepTimeMin: 15, popular: 4 },
      { nameBn: 'চিকেন কারি', nameEn: 'Chicken Curry', price: 15000, prepTimeMin: 15, popular: 2 },
      { nameBn: 'গরুর কালা ভুনা', nameEn: 'Kala Bhuna', price: 32000, prepTimeMin: 25, tags: ['জনপ্রিয়'], popular: 4 },
    ],
  },
  {
    nameBn: 'ভর্তা ও ভাজি',
    nameEn: 'Bharta & Fry',
    items: [
      { nameBn: 'আলু ভর্তা', nameEn: 'Mashed Potato', price: 5000, prepTimeMin: 5, popular: 3 },
      { nameBn: 'শুঁটকি ভর্তা', nameEn: 'Dried Fish Bharta', price: 9000, prepTimeMin: 10, popular: 2 },
      { nameBn: 'বেগুন ভর্তা', nameEn: 'Eggplant Bharta', price: 6000, prepTimeMin: 8, popular: 1 },
      { nameBn: 'ডিম ভাজি', nameEn: 'Fried Egg', price: 4000, prepTimeMin: 5, popular: 3 },
      { nameBn: 'সবজি ভাজি', nameEn: 'Mixed Vegetables', price: 8000, prepTimeMin: 10, popular: 1 },
      { nameBn: 'মসুর ডাল', nameEn: 'Lentil Dal', price: 7000, prepTimeMin: 8, popular: 2 },
    ],
  },
  {
    nameBn: 'নাস্তা',
    nameEn: 'Snacks',
    items: [
      { nameBn: 'চিকেন ফ্রাই', nameEn: 'Fried Chicken', price: 14000, prepTimeMin: 12, popular: 2 },
      { nameBn: 'ফ্রেঞ্চ ফ্রাই', nameEn: 'French Fries', price: 9000, prepTimeMin: 8, popular: 2 },
      { nameBn: 'চিকেন সমুচা (৩ পিস)', nameEn: 'Chicken Samosa (3)', price: 6000, prepTimeMin: 5, popular: 2 },
      { nameBn: 'ভেজিটেবল রোল', nameEn: 'Vegetable Roll', price: 7000, prepTimeMin: 8, popular: 1 },
    ],
  },
  {
    nameBn: 'পানীয়',
    nameEn: 'Drinks',
    items: [
      { nameBn: 'বোরহানি', nameEn: 'Borhani', price: 6000, prepTimeMin: 2, popular: 5 },
      { nameBn: 'মাঙ্গো লাচ্ছি', nameEn: 'Mango Lassi', price: 10000, prepTimeMin: 3, popular: 3 },
      { nameBn: 'লেবুর শরবত', nameEn: 'Lemonade', price: 5000, prepTimeMin: 3, popular: 3 },
      { nameBn: 'ডাবের পানি', nameEn: 'Coconut Water', price: 8000, prepTimeMin: 1, popular: 1 },
      { nameBn: 'কোমল পানীয় (৫০০ মি.লি.)', nameEn: 'Soft Drink 500 ml', price: 5000, prepTimeMin: 0, popular: 4 },
      { nameBn: 'পানি (৫০০ মি.লি.)', nameEn: 'Water 500 ml', price: 2000, prepTimeMin: 0, popular: 5 },
      { nameBn: 'দুধ চা', nameEn: 'Milk Tea', price: 3000, prepTimeMin: 3, popular: 3 },
    ],
  },
  {
    nameBn: 'মিষ্টি',
    nameEn: 'Dessert',
    items: [
      { nameBn: 'রসমালাই', nameEn: 'Rasmalai', price: 8000, prepTimeMin: 2, popular: 2 },
      { nameBn: 'ফিরনি', nameEn: 'Firni', price: 7000, prepTimeMin: 2, popular: 2 },
      { nameBn: 'গুলাব জামুন (২ পিস)', nameEn: 'Gulab Jamun (2)', price: 6000, prepTimeMin: 2, popular: 1 },
      { nameBn: 'মিষ্টি দই', nameEn: 'Sweet Yogurt', price: 9000, prepTimeMin: 2, popular: 2 },
    ],
  },
];
