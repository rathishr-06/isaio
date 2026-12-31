# isAIO website

React and Vite, with plain CSS. Start the server first, then:

```powershell
npm install
npm run dev
```

- `src/pages` has one file for each page, and `src/components` has the parts they share.
- `src/api.js` is the only file that talks to the server.
- `src/navigation.js` builds the menu from the business and the person's role.
- `npm run lint` checks the code, and `npm run build` makes the live version in `dist`.
