import {
    LayoutDashboard,
    Package,
    FileText,
    DollarSign,
    Handshake,
    Truck,
    ShieldCheck,
    Building2,
    Inbox,
    Send,
    Scale,
    BarChart3,
    Home,
    Info,
    Store,
    ClipboardList,
    Activity,
    Percent,
    MapPin,
    Bell,
} from 'lucide-react'
import { FEATURES, isFeatureEnabled } from '../../hooks/useFeatureFlags'
import { getTranslation } from '../../hooks/useTranslation'

// These builders run outside React components, so they read the texts for the given language directly.
const trFor = (isAr) => (key) => getTranslation(key, isAr ? 'ar' : 'en')

// Nav items that only show when their feature flag is ON (by item key or path).
const FEATURE_BY_KEY = {
    marketplace: FEATURES.PRODUCT_CATALOG,
    'my-products': FEATURES.PRODUCT_CATALOG,
    negotiations: FEATURES.PRODUCT_NEGOTIATION,
}
const FEATURE_BY_PATH = {
    '/marketplace': FEATURES.PRODUCT_CATALOG,
}

const isItemVisible = (item, flags) => {
    const feature = FEATURE_BY_KEY[item.key] || FEATURE_BY_PATH[item.path]
    return !feature || isFeatureEnabled(flags, feature)
}

export const getPublicLinks = (isAr, flags) => buildPublicLinks(isAr).filter((item) => isItemVisible(item, flags))

const buildPublicLinks = (isAr) => {
    const t = trFor(isAr)
    return [
        { label: t('nav.home'), path: '/', icon: Home },
        { label: t('nav.about'), path: '/about', icon: Info },
        { label: t('navConfig.marketplace'), path: '/marketplace', icon: Store },
        { label: t('nav.suppliers'), path: '/suppliers', icon: Building2 },
    ]
}

export function getRoleKey({ isSystemAdmin, isSupplierOnly, isBuyerOnly }) {
    if (isSystemAdmin) return 'admin'
    if (isSupplierOnly) return 'supplier'
    if (isBuyerOnly) return 'buyer'
    return 'dual'
}

export function getRoleLabel(roleKey, isAr) {
    const t = trFor(isAr)
    const labels = {
        admin: t('navConfig.platformAdmin'),
        supplier: t('navConfig.rawMaterialSupplier'),
        buyer: t('navConfig.manufacturerBuyer'),
        dual: t('navConfig.buyerSupplier'),
    }
    return labels[roleKey]
}

function buildAccountSection(isAr) {
    const t = trFor(isAr)
    return {
        key: 'account',
        title: t('navConfig.myAccount'),
        items: [
            { key: 'notifications', label: t('nav.notifications'), icon: Bell, path: '/notifications' },
            { key: 'company', label: t('nav.company'), icon: Building2, path: '/company' },
        ],
    }
}

export function getNavSections(roleKey, isAr, flags) {
    return [...buildNavSections(roleKey, isAr), buildAccountSection(isAr)]
        .map((section) => ({ ...section, items: section.items.filter((item) => isItemVisible(item, flags)) }))
        .filter((section) => section.items.length > 0)
}

function buildNavSections(roleKey, isAr) {
    const t = trFor(isAr)
    const dashboard = {
        key: 'dashboard',
        label: t('nav.dashboard'),
        icon: LayoutDashboard,
        path: '/dashboard',
    }
    const shipments = (label) => ({
        key: 'shipments',
        label,
        icon: Truck,
        path: '/shipments',
    })

    switch (roleKey) {
        case 'admin':
            return [
                {
                    key: 'overview',
                    title: t('navConfig.overview'),
                    items: [
                        { key: 'analytics', label: t('navConfig.analytics'), icon: BarChart3, path: '/admin/analytics' },
                    ],
                },
                {
                    key: 'review',
                    title: t('navConfig.review'),
                    items: [
                        { key: 'verification', label: t('navConfig.verificationQueue'), icon: ShieldCheck, path: '/admin/verification' },
                        { key: 'disputes', label: t('navConfig.disputes'), icon: Scale, path: '/admin/disputes' },
                    ],
                },
                {
                    key: 'operations',
                    title: t('navConfig.operations'),
                    items: [
                        { key: 'admin-catalog', label: t('navConfig.marketplaceManagement'), icon: Package, path: '/admin/catalog' },
                        { key: 'admin-shipping', label: t('navConfig.shipping'), icon: Truck, path: '/admin/shipping' },
                        { key: 'admin-operations', label: t('admin.ops.nav'), icon: Activity, path: '/admin/operations' },
                    ],
                },
                {
                    key: 'settings',
                    title: t('navConfig.settings'),
                    items: [
                        { key: 'admin-commission', label: t('admin.commission.nav'), icon: Percent, path: '/admin/commission' },
                        { key: 'admin-governorates', label: t('admin.governorates'), icon: MapPin, path: '/admin/governorates' },
                    ],
                },
            ]

        case 'supplier':
            return [
                { key: 'main', items: [dashboard] },
                {
                    key: 'sourcing',
                    title: t('navConfig.marketSourcing'),
                    items: [
                        { key: 'marketplace', label: t('navConfig.marketplace'), icon: Store, path: '/marketplace', match: ['/catalog'] },
                        { key: 'my-products', label: t('navConfig.myListedProducts'), icon: Package, path: '/catalog/my-products' },
                        { key: 'negotiations', label: t('navConfig.priceNegotiations'), icon: Handshake, path: '/negotiations' },
                        { key: 'rfqs', label: t('navConfig.openMarketRfqs'), icon: FileText, path: '/rfqs' },
                        { key: 'offers', label: t('nav.offers'), icon: Send, path: '/offers' },
                    ],
                },
                {
                    key: 'operations',
                    title: t('navConfig.operations'),
                    items: [
                        { key: 'deals', label: t('navConfig.orders'), icon: ClipboardList, path: '/deals' },
                        shipments(t('navConfig.shipmentTracking')),
                    ],
                },
            ]

        case 'buyer':
            return [
                { key: 'main', items: [dashboard] },
                {
                    key: 'sourcing',
                    title: t('navConfig.sourcingMarket'),
                    items: [
                        { key: 'marketplace', label: t('navConfig.marketplace'), icon: Store, path: '/marketplace', match: ['/catalog'] },
                        { key: 'negotiations', label: t('navConfig.priceNegotiations'), icon: Handshake, path: '/negotiations' },
                        { key: 'suppliers', label: t('navConfig.supplierDirectory'), icon: Building2, path: '/suppliers' },
                        { key: 'rfqs', label: t('navConfig.procurementRfqs'), icon: FileText, path: '/rfqs' },
                        { key: 'offers', label: t('navConfig.receivedOffers'), icon: Inbox, path: '/offers' },
                    ],
                },
                {
                    key: 'operations',
                    title: t('navConfig.operations'),
                    items: [
                        { key: 'deals', label: t('navConfig.orders'), icon: ClipboardList, path: '/deals' },
                        shipments(t('navConfig.shipmentTracking')),
                    ],
                },
            ]

        default:
            return [
                { key: 'main', items: [dashboard] },
                {
                    key: 'sourcing',
                    title: t('navConfig.sourcingMarket'),
                    items: [
                        { key: 'marketplace', label: t('navConfig.marketplace'), icon: Store, path: '/marketplace', match: ['/catalog'] },
                        { key: 'my-products', label: t('navConfig.myListedProducts'), icon: Package, path: '/catalog/my-products' },
                        { key: 'negotiations', label: t('navConfig.priceNegotiations'), icon: Handshake, path: '/negotiations' },
                        { key: 'suppliers', label: t('navConfig.supplierDirectory'), icon: Building2, path: '/suppliers' },
                        { key: 'rfqs', label: t('navConfig.rfqs'), icon: FileText, path: '/rfqs' },
                        { key: 'offers', label: t('rfq.offersCount'), icon: DollarSign, path: '/offers' },
                    ],
                },
                {
                    key: 'operations',
                    title: t('navConfig.operations'),
                    items: [
                        { key: 'deals', label: t('deals.title.all'), icon: ClipboardList, path: '/deals' },
                        shipments(t('navConfig.shipmentTracking')),
                    ],
                },
            ]
    }
}

// Only ONE item is active at a time: the one with the longest matching path, so
// /catalog/my-products activates "my-products" and not the "marketplace" (match: ['/catalog']).
export function getActiveItemKey(pathname, sections) {
    let bestKey = null
    let bestLength = -1
    for (const section of sections) {
        for (const item of section.items) {
            for (const p of [item.path, ...(item.match || [])]) {
                const matches = p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(p + '/')
                if (matches && p.length > bestLength) {
                    bestKey = item.key
                    bestLength = p.length
                }
            }
        }
    }
    return bestKey
}

export function isPathActive(pathname, item) {
    const paths = [item.path, ...(item.match || [])]
    return paths.some((p) =>
        p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(p + '/')
    )
}
