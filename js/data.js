export const CATEGORIES = [
  ['shoes', 'Shoes'], ['tops', 'Tops'], ['bottoms', 'Pants & shorts'], ['jackets', 'Jackets'],
  ['formal', 'Smart & formal'], ['sleep', 'Sleep'], ['swim', 'Swim'], ['accessories', 'Accessories'],
];
export const catName = id => (CATEGORIES.find(c => c[0] === id) || [id, id])[1];

export const COLOURS = [
  ['black', '#16171a', true], ['white', '#f7f6f2', true], ['grey', '#8b8f94', true], ['navy', '#1f2d4d', true],
  ['blue', '#4a72a8', true], ['brown', '#6b4a33', true], ['tan', '#b98a58', true], ['beige', '#d8c7a6', true],
  ['olive', '#6c6b3c', true], ['green', '#2f7d4f', false], ['red', '#bb3a32', false], ['burgundy', '#6e2233', false],
  ['orange', '#d96f22', false], ['yellow', '#e3bb2c', false], ['pink', '#d9849b', false], ['purple', '#6f4c99', false],
  ['multi', 'multi', false],
];
export const colour = id => COLOURS.find(c => c[0] === id);

export const CONDITIONS = [['good', 'Good'], ['tired', 'Getting tired'], ['replace', 'Replace']];
export const OCCASIONS = [['casual', 'Casual'], ['work', 'Work'], ['out', 'Going out'], ['smart', 'Smart'], ['camping', 'Camping']];
export const ABOUT_AGES = [['0', 'New'], ['1', '1 yr'], ['2', '2 yrs'], ['3', '3 yrs'], ['5', '5+ yrs']];
export const SLOTS = [['top', 'Top'], ['bottom', 'Bottom'], ['shoes', 'Shoes'], ['layer', 'Layer']];

// Where an item sits in an outfit (null = not part of mix and match).
export const slotOf = item => ({ tops: 'top', bottoms: 'bottom', shoes: 'shoes', jackets: 'layer' })[item.category]
  || (item.category === 'formal' ? item.wornAs || null : null);

const b = (id, category, name, target, extra = {}) => ({ id, category, name, target, ...extra });
export const BASICS = [
  b('sneakers-white', 'shoes', 'Clean everyday sneakers', 1), b('sneakers-run', 'shoes', 'Running or gym shoes', 1),
  b('boots', 'shoes', 'Leather boots', 1), b('dress-shoes', 'shoes', 'Dress shoes', 1),
  b('thongs', 'shoes', 'Thongs or slides', 1), b('hike', 'shoes', 'Hiking or work boots', 1),
  b('tees', 'tops', 'Plain tees', 6), b('polos', 'tops', 'Polos', 2), b('casual-shirts', 'tops', 'Casual button-up shirts', 3),
  b('knit', 'tops', 'Jumper or knit', 2), b('hoodie', 'tops', 'Hoodie or sweatshirt', 1), b('active-tops', 'tops', 'Training tops', 3),
  b('jeans', 'bottoms', 'Jeans', 2), b('chinos', 'bottoms', 'Chinos', 2), b('shorts', 'bottoms', 'Casual shorts', 3),
  b('active-shorts', 'bottoms', 'Training shorts or trackies', 2),
  b('rain', 'jackets', 'Rain jacket', 1), b('casual-jacket', 'jackets', 'Casual jacket', 1), b('warm-coat', 'jackets', 'Warm coat or puffer', 1),
  b('dress-shirt', 'formal', 'Dress shirts', 2, { wornAs: 'top' }), b('suit-trousers', 'formal', 'Dress trousers', 1, { wornAs: 'bottom' }),
  b('blazer', 'formal', 'Blazer or suit jacket', 1, { wornAs: 'layer' }), b('tie', 'formal', 'Tie', 1),
  b('jocks', 'underwear', 'Jocks', 10, { countOnly: true }), b('socks', 'underwear', 'Everyday socks', 10, { countOnly: true }),
  b('dress-socks', 'underwear', 'Dress socks', 3, { countOnly: true }), b('sport-socks', 'underwear', 'Sport socks', 4, { countOnly: true }),
  b('pjs', 'sleep', 'Sleep shorts or pyjamas', 3),
  b('swimmers', 'swim', 'Boardies or swimmers', 2),
  b('belt', 'accessories', 'Belts', 2), b('watch', 'accessories', 'Watch', 1), b('sunnies', 'accessories', 'Sunglasses', 1),
  b('hat', 'accessories', 'Cap or broad-brim hat', 2), b('beanie', 'accessories', 'Beanie', 1), b('bag', 'accessories', 'Day bag', 1),
];
export const basicCategoryName = id => id === 'underwear' ? 'Underwear & socks' : catName(id);

// Packing lines: [name, group, rule]. A number is fixed; {n, plus, max} is ceil(nights * n) + plus.
const per = (n, plus = 0, max = 10) => ({ n, plus, max });
const TOILET = [['Toothbrush and paste', 'Toiletries', 1], ['Deodorant', 'Toiletries', 1], ['Medication', 'Essentials', 1]];
const BASE = [['Phone charger', 'Essentials', 1], ['Wallet, keys and ID', 'Essentials', 1]];
const DAYS = [['Jocks', 'Clothes', per(1, 1)], ['Socks', 'Clothes', per(1, 1)], ['Tops', 'Clothes', per(1, 0, 8)]];
export const TEMPLATES = [
  { id: 'weekend', name: 'Weekend away', nights: 2, lines: [...DAYS, ['Pants or shorts', 'Clothes', per(0.4, 1, 5)], ['Jacket or jumper', 'Clothes', 1],
    ['Sleepwear', 'Clothes', per(0.3, 0, 3)], ['Spare shoes', 'Clothes', 1], ...TOILET, ['Razor', 'Toiletries', 1], ...BASE] },
  { id: 'beach', name: 'Beach holiday', nights: 5, lines: [...DAYS, ['Shorts', 'Clothes', per(0.4, 1, 5)], ['Boardies or swimmers', 'Clothes', 2],
    ['Thongs', 'Clothes', 1], ['Hat', 'Clothes', 1], ['Sunglasses', 'Gear', 1], ['Beach towel', 'Gear', 1], ['Sunscreen SPF 50+', 'Toiletries', 1],
    ['Insect repellent', 'Toiletries', 1], ...TOILET, ...BASE] },
  { id: 'camping', name: 'Camping', nights: 2, lines: [...DAYS, ['Pants or shorts', 'Clothes', per(0.4, 1, 4)], ['Warm layer', 'Clothes', 2],
    ['Rain jacket', 'Clothes', 1], ['Boots', 'Clothes', 1], ['Beanie and hat', 'Clothes', 1], ['Tent, pegs and mallet', 'Gear', 1], ['Sleeping bag', 'Gear', 1],
    ['Sleeping mat', 'Gear', 1], ['Torch or headlamp', 'Gear', 1], ['Spare batteries', 'Gear', 1], ['Camp stove and gas', 'Gear', 1], ['Esky and ice', 'Gear', 1],
    ['Water (litres)', 'Gear', per(3, 3, 40)], ['Rubbish bags', 'Gear', 2], ['First aid kit', 'Essentials', 1], ['Sunscreen', 'Toiletries', 1],
    ['Insect repellent', 'Toiletries', 1], ['Toilet paper', 'Toiletries', 1], ...TOILET, ['Power bank', 'Essentials', 1], ...BASE] },
  { id: 'out', name: 'Going out', nights: 0, lines: [['Outfit', 'Clothes', 1], ['Jacket', 'Clothes', 1], ['Wallet, keys and ID', 'Essentials', 1],
    ['Phone, charged', 'Essentials', 1], ['Deodorant', 'Toiletries', 1], ['Mints or gum', 'Essentials', 1]] },
  { id: 'work', name: 'Work trip', nights: 2, lines: [['Jocks', 'Clothes', per(1, 1)], ['Socks', 'Clothes', per(1, 1)], ['Work shirts', 'Clothes', per(1, 0, 7)],
    ['Dress trousers', 'Clothes', per(0.3, 1, 3)], ['Blazer or suit jacket', 'Clothes', 1], ['Dress shoes', 'Clothes', 1], ['Belt', 'Clothes', 1],
    ['Sleepwear', 'Clothes', per(0.3, 0, 3)], ['Gym gear', 'Clothes', 1], ['Laptop and charger', 'Essentials', 1], ...TOILET, ['Razor', 'Toiletries', 1], ...BASE] },
  { id: 'cold', name: 'Cold weather', nights: 3, lines: [...DAYS, ['Thermals (sets)', 'Clothes', per(0.5, 0, 4)], ['Jumpers', 'Clothes', per(0.3, 1, 3)],
    ['Warm coat', 'Clothes', 1], ['Long pants', 'Clothes', per(0.4, 1, 4)], ['Boots', 'Clothes', 1], ['Beanie', 'Clothes', 1], ['Gloves', 'Clothes', 1],
    ['Scarf', 'Clothes', 1], ['Lip balm', 'Toiletries', 1], ...TOILET, ...BASE] },
];
export const GROUPS = ['Clothes', 'Toiletries', 'Gear', 'Essentials'];
export const qtyFor = (rule, nights) => typeof rule === 'number' ? rule
  : Math.max(1, Math.min(rule.max, Math.ceil(nights * rule.n) + rule.plus));
