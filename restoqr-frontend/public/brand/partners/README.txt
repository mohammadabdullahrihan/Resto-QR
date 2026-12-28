Delivery-app logos (Foodpanda, Pathao Food, Foodi)
==================================================

There are no logo files here on purpose. These companies have not given RestoQR a brand pack, and RestoQR has no contract with them yet.
The "connects to" section (src/features/marketing/Connects.jsx) writes their names as plain text, marked "coming".

To show a logo once a company has supplied its approved logo:
1. Put the file here, e.g. foodpanda.webp (transparent background, about 2x the display size).
2. In Connects.jsx add it to DELIVERY_LOGOS: { foodpanda: '/brand/partners/foodpanda.webp' }.
3. Keep the line on the page that says there is no partnership until there is one.
