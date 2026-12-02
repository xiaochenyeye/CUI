import React from 'react'
import PropTypes from 'prop-types'
import { ProductRegion } from '../../../shop-region'

const Product = ({ price, quantity, title }) => (
  <ProductRegion><div data-motion-id="summary">
    {`${title} - $${price}${quantity ? ` x ${quantity}` : ''}`}
  </div></ProductRegion>
)

Product.propTypes = {
  price: PropTypes.number,
  quantity: PropTypes.number,
  title: PropTypes.string
}

export default Product
