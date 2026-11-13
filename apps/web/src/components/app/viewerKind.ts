'use client';

import { createContext, useContext } from 'react';

/**
 * True when the signed-in viewer is an organisation or institution. Set by the
 * home feed. Person-to-person actions (Connect) are hidden for them:
 * organisations follow and are followed; they do not connect with people.
 */
export const ViewerIsOrgContext = createContext(false);

export const useViewerIsOrg = (): boolean => useContext(ViewerIsOrgContext);
