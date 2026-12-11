// RBAC matrix moved from the old frontend/test-runner.js node script (it could no longer
// resolve extensionless imports and its other groups duplicated format/axios tests).
import { describe, it } from 'vitest'
import assert from 'node:assert/strict'
import { checkPermissions } from './usePermissions'

describe('checkPermissions role matrix', () => {
  it('matches the backend policies per role', () => {
    // Case 1: Public anonymous visitor
    const pAnon = checkPermissions(null)
    assert.equal(pAnon.canManageRfqs, false)
    assert.equal(pAnon.canSubmitOffers, false)
    assert.equal(pAnon.canManageDeals, false)
    assert.equal(pAnon.isSystemAdmin, false)

    // Case 2: Unapproved company Owner (Pending verification)
    const pPendingOwner = checkPermissions({
      company: { role: 'Owner', canPerformCommercialActivities: false },
    })
    assert.equal(pPendingOwner.isVerified, false)
    assert.equal(pPendingOwner.canManageRfqs, false, 'Unapproved company cannot manage RFQs')
    assert.equal(pPendingOwner.canSubmitOffers, false, 'Unapproved company cannot submit offers')
    assert.equal(pPendingOwner.canManageVerificationDocs, true, 'Owner can upload verification docs')

    // Case 3: Verified Buyer Procurement Manager
    const pBuyerPM = checkPermissions({
      company: { role: 'ProcurementManager', canPerformCommercialActivities: true },
    })
    assert.equal(pBuyerPM.canManageRfqs, true, 'Procurement Manager can manage RFQs')
    assert.equal(pBuyerPM.canSubmitOffers, false, 'Procurement Manager cannot submit supplier offers')
    assert.equal(pBuyerPM.canManageDeals, true, 'Procurement Manager can manage deals')
    assert.equal(pBuyerPM.canEditCompanyProfile, false, 'Procurement Manager cannot edit company profile')

    // Case 4: Verified Supplier Sales Manager
    const pSupplierSales = checkPermissions({
      company: { role: 'SalesManager', companyType: 'Supplier', canPerformCommercialActivities: true },
    })
    assert.equal(pSupplierSales.canManageRfqs, false, 'Sales Manager cannot manage buyer RFQs')
    assert.equal(pSupplierSales.canSubmitOffers, true, 'Sales Manager can submit supplier offers')
    assert.equal(pSupplierSales.canManageShipments, true, 'Sales Manager can arrange shipments')

    // Case 5: Verified Member (Read-only regular employee)
    const pMember = checkPermissions({
      company: { role: 'Member', canPerformCommercialActivities: true },
    })
    assert.equal(pMember.canManageRfqs, false)
    assert.equal(pMember.canSubmitOffers, false)
    assert.equal(pMember.canManageDeals, false)
    assert.equal(pMember.canEditCompanyProfile, false)

    // Case 6: Platform System Administrator
    const pAdmin = checkPermissions({
      isSystemAdmin: true,
    })
    assert.equal(pAdmin.isSystemAdmin, true)
  })
})
