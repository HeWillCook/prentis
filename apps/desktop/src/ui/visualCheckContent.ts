import raw from '../../review/visual-check.json?raw'
import { parseVisualCheckJson } from './visualCheckLogic'

export const visualCheckLoad = parseVisualCheckJson(raw)
