import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// Lazy surfaces and full-room renders can take over a second when several test files
// compete for CPU; wait for the UI instead of turning load into a false failure.
configure({ asyncUtilTimeout: 3000 })

afterEach(cleanup)
