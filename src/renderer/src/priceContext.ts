import { createContext } from 'react'

/** Changes when prices were downloaded, so that every place that shows them asks again. */
export const PriceContext = createContext(0)
