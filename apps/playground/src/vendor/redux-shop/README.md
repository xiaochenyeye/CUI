# Integration fixture: Redux Shopping Cart

Source: [reduxjs/redux v4.2.1 shopping-cart](https://github.com/reduxjs/redux/tree/v4.2.1/examples/shopping-cart/src), [upstream license](./LICENSE.md). The vendored source uses local assets and needs no third-party request at runtime.

The original App, connected containers, ProductItem, ProductsList, Cart, reducers, action creators, catalog JSON and mock API are retained. JSX-containing modules use `.jsx` extensions for Vite. Only Product's view is adapted: wrap it with ProductRegion, mark its existing div, and express the original text interpolation as a single string so natural wrapping uses one text run. No inventory, checkout or quantity logic is changed. The trial shell supplies the store, styles, native baseline and fault/retry controls. This is an independent open-source reference application, not a customer production deployment.
