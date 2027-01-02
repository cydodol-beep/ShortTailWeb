/**
 * ShortTail Web Store - Customer Self-Service Ordering App
 * Integrated with Supabase POS Database
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './lib/supabase';
import {
  getStoreSettingsCached,
  getCatalogCache,
  setCatalogCache,
  updateCatalogCacheProducts,
  type ShopGroups,
} from './lib/storeCache';
import { safeSaveActiveCustomer, safeSaveCart } from './lib/storage';
import { customerAuth, keepLocalPets, useCustomerSession } from './lib/customerAuth';
import { ACCESS_CHANGED, useMyReseller } from './lib/reseller';
import { ResellerPage } from './pages/Reseller';
import {
  initSilentTrafficTracker,
  trackTrafficViewChange,
  updateTrafficCustomerContext,
} from './lib/trafficTracker';
import { Customer, Product, ProductVariant, Category, CartItem, Order } from './types';
import { generateCustomOrderId, getProductTotalStock, isProductActive } from './lib/utils';
import { Menu } from './components/Menu';
import { useBackClose } from './lib/backClose';
import { loadProduct3D, modelUrl } from './lib/custom3d/data';
import { itemLabel, splitLines, variantColors, type Product3D } from './lib/custom3d/rules';
import type { OrderRow } from './lib/orders';
import { addTag, changeQty, orderLines, removeLine, variantLeft } from './lib/cart3d';
import { CustomerProfile, PetDialog } from './components/CustomerProfile';
import { PetInvite } from './components/PetInvite';
import { CoinPopup, MascotDrawing } from './components/Points';
import { PointsHint, PointsTour } from './components/PointsGuide';
import { spendPoints, usePoints, type PointsUsed, type Reward } from './lib/points';
import { WelcomeCard, welcomeDue } from './components/WelcomeCard';
import { ProductPicks, type Pick } from './components/ProductPicks';
import { CustomerValidation, WA_HELP_URL } from './components/CustomerValidation';
import { Navbar } from './components/Navbar';
import { ProductCard } from './components/ProductCard';
import { arrangeShelf, picksFor } from './lib/shelf';
import { type Brand, forSection, inCategory, offered, type PetSection, sectionFor, sectionFromUrl, shownCategories, suitsLabel, titleOf } from './lib/petSections';
import { PetSectionPicker } from './components/PetSectionPicker';
import { FeaturedProductCarousel } from './components/FeaturedProductCarousel';
import { ProductDetailModal } from './components/ProductDetailModal';
import { Custom3DModal } from './components/Custom3DModal';
import { CartDrawer } from './components/CartDrawer';
import { BottomNav } from './components/BottomNav';
import { CheckoutModal } from './components/CheckoutModal';
import { GeminiPromptModal } from './components/GeminiPromptModal';
import { ShortTailFamily } from './components/ShortTailFamily';
import { ADMIN_WA_NUMBER, WhatsAppChatModal } from './components/WhatsAppChatModal';
import { ResellerModal } from './components/ResellerModal';
import { ThankYouNotePage } from './pages/ThankYouNote';
import { LostAndFoundPage, PublicPetTagPage } from './pages/LostAndFound';
import { AnabulPassportPage, PublicAnabulPassportPage } from './pages/AnabulPassport';
import { Package, RefreshCw, ShoppingBag, Sparkles, Store, MessageSquare, Building2, Heart, X } from 'lucide-react';
import { motion } from 'motion/react';

const RESELLER_WA_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon periksa akun reseller saya.')}`;

/** Halaman reseller sudah pernah dibuka sejak login terakhir di tab ini. */
function resellerOpened(value?: boolean) {
  try {
    if (value === undefined) return sessionStorage.getItem('shorttail_reseller_opened') === '1';
    if (value) sessionStorage.setItem('shorttail_reseller_opened', '1');
    else sessionStorage.removeItem('shorttail_reseller_opened');
  } catch {
    // penyimpanan diblokir: dialihkan lagi setiap kali toko dibuka
  }
  return false;
}

export default function App() {
  // Active Customer State
  const [customer, setCustomer] = useState<Customer | null>(() => {
    try {
      const saved = localStorage.getItem('shorttail_active_customer');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Data States
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shelf, setShelf] = useState<string[]>([]); // urutan produk di Koleksi Lengkap
  const [noPhoto, setNoPhoto] = useState<Set<string>>(new Set());
  const [bought, setBought] = useState<{ product_id: string; variant_id: string | null }[]>([]);
  const [storeLogo, setStoreLogo] = useState<string | null>(null);
  const [storeName, setStoreName] = useState<string>('ShortTail Web Store');
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // Filter States
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [{ sections, brands, freezer }, setGroups] = useState<ShopGroups>({ sections: null, brands: null, freezer: new Set() });
  const [section, setSection] = useState<string | null>(null); // jenis hewan yang dipilih; null: semua
  const [onlyFreezer, setOnlyFreezer] = useState(false);
  const sectionTouched = useRef(false); // sudah memilih sendiri, jadi tidak diganti otomatis
  const [dropped, setDropped] = useState<string[]>([]); // nama barang yang dikeluarkan dari keranjang

  // Cart State
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('shorttail_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const catalogRef = useRef<HTMLDivElement>(null);
  // Halaman depan hanya denah. Produk terbuka di dalam panel; tombol Kembali menutupnya.
  const [catalogOpen, setCatalogOpen] = useState(false);

  // Modals
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [lastCartSummary, setLastCartSummary] = useState<{ name: string; quantity: number; price: number; custom?: boolean }[]>([]);
  const [products3D, setProducts3D] = useState<Map<string, Product3D>>(new Map());
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);

  // WhatsApp Chat Modal States
  const [isWhatsAppChatOpen, setIsWhatsAppChatOpen] = useState(false);
  const [whatsAppInitialProduct, setWhatsAppInitialProduct] = useState<Product | null>(null);
  const [whatsAppInitialText, setWhatsAppInitialText] = useState<string>('');

  // Reseller Modal State
  const [isResellerModalOpen, setIsResellerModalOpen] = useState(false);

  // Subfolder / Subpage Route: 'store' | 'thankyou-note' | 'lost-found' | 'public-tag' | 'anabul-passport' | 'public-passport-tag'
  const [viewMode, setViewMode] = useState<'store' | 'profil' | 'thankyou-note' | 'lost-found' | 'public-tag' | 'anabul-passport' | 'public-passport-tag' | 'reseller'>(() => {
    try {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      const search = new URLSearchParams(window.location.search);
      const pageParam = search.get('page')?.toLowerCase() || search.get('view')?.toLowerCase();

      // 1a. Check for dedicated public Anabul Passport QR scan (view-only)
      if (
        pageParam === 'passport-tag' ||
        path.includes('/passport-tag')
      ) {
        return 'public-passport-tag';
      }

      // 1b. Check for dedicated public QR pet tag scan (view-only)
      if (
        pageParam === 'tag' ||
        path.includes('/tag') ||
        (search.has('cust') && pageParam !== 'lost-found' && !pageParam?.includes('passport'))
      ) {
        return 'public-tag';
      }

      if (pageParam === 'profil') return 'profil';
      if (pageParam === 'reseller') return 'reseller';

      // 2a. Check for Anabul Passport management page
      if (
        path.includes('passport') ||
        path.includes('anabul-passport') ||
        hash.includes('passport') ||
        pageParam?.includes('passport')
      ) {
        return 'anabul-passport';
      }

      // 2b. Check for Lost & Found management page
      if (
        path.includes('lost') ||
        hash.includes('lost') ||
        pageParam?.includes('lost') ||
        path.includes('found') ||
        hash.includes('found')
      ) {
        return 'lost-found';
      }

      // 3. Check for Thank You note
      if (
        path.includes('thank') ||
        hash.includes('thank') ||
        pageParam?.includes('thank')
      ) {
        return 'thankyou-note';
      }
    } catch {
      // ignore
    }
    return 'store';
  });

  // Tamu membuka halaman login dari toko: ?login=checkout atau ?login=toko. Di alamat supaya bertahan sepulang dari Google.
  const readLoginFor = () => new URLSearchParams(window.location.search).get('login');
  const [loginFor, setLoginFor] = useState<string | null>(readLoginFor);
  const [inviteClosed, setInviteClosed] = useState(false);
  const [welcome, setWelcome] = useState(welcomeDue);
  // Tab di belakang atau halaman yang dimuat browser lebih dulu: kartu menunggu sampai halamannya dilihat.
  const [pageSeen, setPageSeen] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    if (pageSeen) return;
    const look = () => { if (document.visibilityState === 'visible') setPageSeen(true); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [pageSeen]);
  // Ajakan mengisi anabul. petHint: nama dari tag yang dipesan; null berarti belum pernah memesan.
  const [petHint, setPetHint] = useState<string | null>(null);
  const [petReminder, setPetReminder] = useState(true);
  const [petFormOpen, setPetFormOpen] = useState(false);
  const [petSaved, setPetSaved] = useState('');

  useEffect(() => {
    const handleLocationChange = () => {
      setLoginFor(readLoginFor());
      try {
        const path = window.location.pathname.toLowerCase();
        const hash = window.location.hash.toLowerCase();
        const search = new URLSearchParams(window.location.search);
        const pageParam = search.get('page')?.toLowerCase() || search.get('view')?.toLowerCase();

        if (
          pageParam === 'passport-tag' ||
          path.includes('/passport-tag')
        ) {
          setViewMode('public-passport-tag');
        } else if (
          pageParam === 'tag' ||
          path.includes('/tag') ||
          (search.has('cust') && pageParam !== 'lost-found' && !pageParam?.includes('passport'))
        ) {
          setViewMode('public-tag');
        } else if (pageParam === 'profil') {
          setViewMode('profil');
        } else if (pageParam === 'reseller') {
          setViewMode('reseller');
        } else if (
          path.includes('passport') ||
          path.includes('anabul-passport') ||
          hash.includes('passport') ||
          pageParam?.includes('passport')
        ) {
          setViewMode('anabul-passport');
        } else if (
          path.includes('lost') ||
          hash.includes('lost') ||
          pageParam?.includes('lost') ||
          path.includes('found') ||
          hash.includes('found')
        ) {
          setViewMode('lost-found');
        } else if (
          path.includes('thank') ||
          hash.includes('thank') ||
          pageParam?.includes('thank')
        ) {
          setViewMode('thankyou-note');
        } else {
          setViewMode('store');
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const navigateToThankYouNote = () => {
    setViewMode('thankyou-note');
    try {
      window.history.pushState({}, '', '?page=thankyou-note');
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToLostAndFound = () => {
    setViewMode('lost-found');
    try {
      window.history.pushState({}, '', '?page=lost-found');
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToProfile = () => {
    setViewMode('profil');
    try {
      window.history.pushState({}, '', '?page=profil');
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToReseller = () => {
    setViewMode('reseller');
    window.history.pushState({}, '', '?page=reseller');
    window.scrollTo({ top: 0 });
  };

  const openLogin = (reason: 'checkout' | 'toko') => {
    setLoginFor(reason);
    try {
      // Pilihan hewan ikut di alamat supaya bertahan sepulang dari Google.
      const slug = sections?.find((s) => s.type === section)?.slug;
      window.history.pushState({}, '', `?login=${reason}${slug ? `&hewan=${slug}` : ''}`);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0 });
  };

  const profileOpen = viewMode === 'profil';
  const catalogShown = catalogOpen && viewMode === 'store' && !loginFor;
  const closeCatalog = () => { setCatalogOpen(false); setSelectedCategoryId(null); setSearchQuery(''); setOnlyFreezer(false); };
  useBackClose(catalogShown, closeCatalog);
  // Yang sedang mengetik atau memilih di kepala halaman tidak kehilangan kursornya.
  useEffect(() => {
    if (catalogShown && !document.activeElement?.closest('header')) catalogRef.current?.focus({ preventScroll: true });
  }, [catalogShown]);
  const pickSection = (type: string | null) => {
    sectionTouched.current = true;
    setSection(type);
  };
  /** `type` tidak diisi: pilihan hewan yang sekarang tidak berubah. */
  const openCatalog = (id: string | null, type?: string | null, cold = false) => {
    setSelectedCategoryId(id);
    setOnlyFreezer(cold);
    if (type !== undefined) pickSection(type);
    setCatalogOpen(true);
    if (profileOpen) navigateToStore();
  };
  const goHome = () => {
    closeCatalog();
    if (profileOpen) navigateToStore();
  };

  const navigateToStore = () => {
    setViewMode('store');
    setLoginFor(null);
    try {
      const cleanUrl =
        window.location.pathname.includes('thank') ||
        window.location.pathname.includes('lost') ||
        window.location.pathname.includes('passport')
          ? '/'
          : window.location.pathname;
      window.history.pushState({}, '', cleanUrl);
    } catch {
      // ignore
    }
    if (products.length === 0 && !loadingData) {
      fetchData();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenWhatsAppChat = (product?: Product | null, initialText?: string) => {
    setWhatsAppInitialProduct(product || null);
    setWhatsAppInitialText(initialText || '');
    setIsWhatsAppChatOpen(true);
  };

  // Yang dijual di toko: merek mati hilang, produk hewan yang masih mati bertanda Coming Soon. Halaman reseller tetap memakai `products`.
  const forSale = useMemo(() => offered(products, sections, brands), [products, sections, brands]);

  // Tautan ?hewan=kucing membuka daftarnya; yang tidak dikenal membuka semua produk.
  const sectionLink = useRef(new URLSearchParams(window.location.search).has('hewan') ? window.location.search : '');
  useEffect(() => {
    if (loadingData || !sectionLink.current) return;
    const type = sectionFromUrl(sectionLink.current, sections);
    sectionLink.current = '';
    openCatalog(null, type);
  }, [loadingData, sections]);

  // Keranjang lama bisa berisi barang yang kini Coming Soon atau mereknya dimatikan.
  useEffect(() => {
    const sold = new Set(forSale.filter((p) => !p.coming_soon).map((p) => p.id));
    const gone = new Set(products.filter((p) => !sold.has(p.id)).map((p) => p.id));
    const out = cart.filter((i) => gone.has(i.product.id));
    if (out.length === 0) return;
    setDropped((prev) => [...new Set([...prev, ...out.map((i) => i.product.name)])]);
    setCart((prev) => prev.filter((i) => !gone.has(i.product.id)));
  }, [products, forSale, cart]);

  // URL Deep Link check for ?product=ID or ?product_id=ID
  useEffect(() => {
    if (products.length > 0) {
      const urlParams = new URLSearchParams(window.location.search);
      const targetProdId = urlParams.get('product') || urlParams.get('product_id') || urlParams.get('item');
      if (targetProdId) {
        const found = forSale.find((p) => String(p.id) === String(targetProdId));
        if (found) {
          setDetailProduct(found);
        }
      }
    }
  }, [forSale]);

  // Login pelanggan (Google). Halaman publik QR tidak memeriksa sesi.
  const session = useCustomerSession(viewMode !== 'public-tag' && viewMode !== 'public-passport-tag');
  useEffect(() => {
    if (session.customer) setCustomer((prev) => keepLocalPets(session.customer!, prev));
  }, [session.customer]);

  // Pelanggan yang hanya diingat perangkat, tanpa sesi login, diperlakukan sebagai tamu.
  const shopper = session.status === 'signed_out' ? null : customer;
  useEffect(() => {
    if (!sectionTouched.current) setSection(sectionFor(shopper?.pets, sections));
  }, [shopper?.pets, sections]);

  const points = usePoints(session.status === 'linked' ? session.customer?.id ?? null : null, !shopper);
  const nickname = (shopper?.pets?.find((pet) => pet.name?.trim())?.name ?? shopper?.name ?? '').trim().split(/\s+/)[0] || 'Kak';
  const [pointsUsed, setPointsUsed] = useState<PointsUsed | null>(null);

  // Sudah pernah memesan tetapi belum punya anabul: ingatkan setiap kali toko dibuka.
  const petless = session.status === 'linked' && !!shopper && !shopper.pets?.length;
  useEffect(() => {
    if (!petless || viewMode !== 'store') return;
    let current = true;
    customerAuth.rpc('my_orders').then(({ data, error }) => {
      const rows = ((!error && data) || []) as OrderRow[];
      const ordered = rows.filter((row) => row.status !== 'cancelled');
      if (current && ordered.length) setPetHint(ordered.find((row) => row.tag_name)?.tag_name ?? '');
    });
    return () => { current = false; };
  }, [petless, shopper?.id, viewMode]);

  // Sudah masuk: lanjutkan yang tadi terpotong.
  useEffect(() => {
    if (!loginFor || viewMode !== 'store' || session.status !== 'linked') return;
    if (loginFor === 'checkout') setIsCartOpen(true);
    setLoginFor(null);
    window.history.replaceState({}, '', window.location.pathname);
  }, [loginFor, viewMode, session.status]);

  // Reseller langsung masuk ke halamannya, sekali per login di tab ini. Tautan produk dan checkout tidak dialihkan.
  const isReseller = session.status === 'linked' && !!session.customer?.is_reseller;
  const reseller = useMyReseller(isReseller ? session.customer!.id : null);
  const autoOpenReseller = useRef<boolean | null>(null);
  autoOpenReseller.current ??= viewMode === 'store' && loginFor !== 'checkout' && !/[?&](product|product_id|item|hewan)=/.test(window.location.search) && !resellerOpened();
  const wasReady = useRef(false);
  useEffect(() => {
    if (viewMode !== 'store') autoOpenReseller.current = false;
    else if (autoOpenReseller.current && (reseller.data || reseller.failed)) {
      autoOpenReseller.current = false;
      if (reseller.data?.status === 'ready') {
        setViewMode('reseller');
        window.history.replaceState({}, '', '?page=reseller');
      }
    }
    if (viewMode !== 'reseller') return;
    if (reseller.data?.status === 'ready') {
      wasReady.current = true;
      resellerOpened(true);
    } else if ((session.status === 'linked' && !isReseller) || reseller.data?.status === 'none' || reseller.data?.status === 'outside') {
      if (wasReady.current) alert(ACCESS_CHANGED);
      wasReady.current = false;
      setViewMode('store');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [viewMode, session.status, isReseller, reseller.data, reseller.failed]);

  const handleChangeCustomer = () => {
    void session.signOut();
    resellerOpened(false);
    wasReady.current = false;
    setCustomer(null);
    setPetHint(null);
    setPetSaved('');
  };

  // Save customer to localStorage safely (never throws QuotaExceededError)
  useEffect(() => {
    safeSaveActiveCustomer(customer);
    updateTrafficCustomerContext(customer);
  }, [customer]);

  // Silent background traffic tracker (zero UI footprint)
  const lastTrackedViewModeRef = useRef<string | null>(null);
  useEffect(() => {
    initSilentTrafficTracker(viewMode, customer);
    lastTrackedViewModeRef.current = viewMode;
  }, []);

  useEffect(() => {
    if (lastTrackedViewModeRef.current !== null && lastTrackedViewModeRef.current !== viewMode) {
      lastTrackedViewModeRef.current = viewMode;
      trackTrafficViewChange(viewMode);
    }
  }, [viewMode]);

  // Save cart to localStorage safely without multi-MB Base64 image bloat
  useEffect(() => {
    safeSaveCart(cart);
  }, [cart]);

  // Track which product IDs have already had their Base64 images requested in this session
  const attemptedImageIdsRef = useRef<Set<string>>(new Set());
  const hydratingImagesRef = useRef<boolean>(false);

  const hydrateProductImages = useCallback(async (sourceProducts: Product[]) => {
    if (hydratingImagesRef.current) return;

    const pendingIds = sourceProducts
      .filter((p) => !p.main_image_url && !attemptedImageIdsRef.current.has(p.id))
      .map((p) => p.id);

    if (pendingIds.length === 0) return;

    hydratingImagesRef.current = true;
    pendingIds.forEach((id) => attemptedImageIdsRef.current.add(id));

    const BATCH_SIZE = 10;
    const CONCURRENT_WAVES = 3;

    try {
      const chunks: string[][] = [];
      for (let i = 0; i < pendingIds.length; i += BATCH_SIZE) {
        chunks.push(pendingIds.slice(i, i + BATCH_SIZE));
      }

      for (let i = 0; i < chunks.length; i += CONCURRENT_WAVES) {
        const waveChunks = chunks.slice(i, i + CONCURRENT_WAVES);
        const waveResults = await Promise.allSettled(
          waveChunks.map((batchIds) =>
            supabase
              .from('products')
              .select('id, main_image_url:shelf_photo') // salinan kecil; foto asli dimuat PhotoZoom
              .in('id', batchIds)
          )
        );

        const waveImgMap = new Map<string, string>();
        waveResults.forEach((res) => {
          if (res.status === 'fulfilled' && !res.value.error && res.value.data) {
            res.value.data.forEach((row: { id: string; main_image_url?: string | null }) => {
              if (row.main_image_url) {
                waveImgMap.set(row.id, row.main_image_url);
              }
            });
          }
        });

        if (waveImgMap.size > 0) {
          setProducts((prev) => {
            const next = prev.map((item) =>
              waveImgMap.has(item.id)
                ? { ...item, main_image_url: waveImgMap.get(item.id) }
                : item
            );
            updateCatalogCacheProducts(next);
            return next;
          });
        }
      }
    } catch (batchErr) {
      console.warn('Product image hydration warning:', batchErr);
    } finally {
      hydratingImagesRef.current = false;
    }
  }, []);

  // Fetch Categories, Products (lightweight metadata), Variants, and Store Settings from Supabase
  const fetchData = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = getCatalogCache();
      if (cached) {
        setCategories(cached.categories);
        setGroups(cached);
        setProducts(cached.products);
        setLoadingData(false);
        getStoreSettingsCached(false).then((settings) => {
          if (settings.store_logo) setStoreLogo(settings.store_logo);
          if (settings.store_name) setStoreName(settings.store_name);
        });
        return;
      }
    } else {
      attemptedImageIdsRef.current.clear();
    }

    setLoadingData(true);
    setDataError(null);

    try {
      const [catRes, prodRes, varRes, settings, noPhotoRes, sectionRes, brandRes, freezerRes] = await Promise.allSettled([
        supabase
          .from('categories')
          .select('*')
          .order('sort_order', { ascending: true }),
        supabase
          .from('products')
          .select('id, name, description, sku, category, category_id, base_price, stock_quantity, has_variants, unit_weight_grams, is_active, created_at, for_pets, brand_id')
          .or('is_active.is.null,is_active.eq.true')
          .order('created_at', { ascending: false }),
        supabase
          .from('product_variants')
          .select('*'),
        getStoreSettingsCached(forceRefresh),
        // Fotonya sendiri menyusul belakangan (berat), jadi di sini cukup tanya produk mana yang tidak punya.
        supabase
          .from('products')
          .select('id')
          .or('main_image_url.is.null,main_image_url.eq.'),
        // '*': kolom show_goods_room boleh belum ada.
        supabase.from('pet_sections').select('*').order('sort_order').order('label'),
        supabase.from('brands').select('id, name, is_active'),
        // Terpisah, supaya toko tetap berjalan sebelum kolom in_freezer dibuat.
        supabase.from('products').select('id').eq('in_freezer', true),
      ]);

      const catData = catRes.status === 'fulfilled' ? catRes.value.data : null;
      const catErr = catRes.status === 'fulfilled' ? catRes.value.error : catRes.reason;
      if (catErr) console.warn('Categories query warning:', catErr);

      const varData = varRes.status === 'fulfilled' ? varRes.value.data : null;
      const varErr = varRes.status === 'fulfilled' ? varRes.value.error : varRes.reason;
      if (varErr) console.warn('Product variants fetch warning:', varErr);

      if (settings.status === 'fulfilled') {
        if (settings.value.store_logo) setStoreLogo(settings.value.store_logo);
        if (settings.value.store_name) setStoreName(settings.value.store_name);
      }

      const prodData = prodRes.status === 'fulfilled' ? prodRes.value.data : null;
      const prodErr =
        prodRes.status === 'fulfilled'
          ? prodRes.value.error
          : { message: String(prodRes.reason) };

      if (prodErr) {
        console.error('Error fetching products:', prodErr);
        setDataError('Gagal mengambil data produk dari Supabase.');
      } else {
        const rawProducts = (prodData as Product[]) || [];
        const rawVariants = (varData as ProductVariant[]) || [];

        const formattedProducts = rawProducts
          .filter(isProductActive)
          .map((p) => {
            const pVars = rawVariants.filter((v) => v.product_id === p.id);
            const hasVar = Boolean(p.has_variants || pVars.length > 0);
            return {
              ...p,
              has_variants: hasVar,
              variants: pVars,
            };
          });

        let finalCategories: Category[] = [];
        if (catData && catData.length > 0) {
          finalCategories = catData as Category[];
        } else if (rawProducts.length > 0) {
          const uniqueCatNames = Array.from(
            new Set(rawProducts.map((p) => p.category).filter(Boolean))
          );
          finalCategories = uniqueCatNames.map((name, idx) => ({
            id: `derived-${idx}`,
            name: name as string,
          }));
        }

        const read = <T,>(res: PromiseSettledResult<{ data: unknown }>) => (res.status === 'fulfilled' && Array.isArray(res.value.data) && res.value.data.length ? (res.value.data as T[]) : null);
        const groups: ShopGroups = { sections: read<PetSection>(sectionRes), brands: read<Brand>(brandRes), freezer: new Set(read<{ id: string }>(freezerRes)?.map((p) => p.id)) };
        setCategories(finalCategories);
        setGroups(groups);
        const photoless = new Set(((noPhotoRes.status === 'fulfilled' && noPhotoRes.value.data) || []).map((p) => p.id as string));
        setProducts(formattedProducts);
        setNoPhoto(photoless);
        setShelf(arrangeShelf(formattedProducts, photoless));
        setCatalogCache(finalCategories, formattedProducts, groups);
        setLoadingData(false);
      }
    } catch (err: any) {
      console.error('Fetch data exception:', err);
      setDataError('Terjadi kesalahan jaringan saat terhubung ke database.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  // Load only the data needed for the active viewMode
  useEffect(() => {
    if (viewMode === 'public-tag' || viewMode === 'public-passport-tag') {
      setLoadingData(false);
      return;
    }

    if (viewMode === 'store' || viewMode === 'profil' || viewMode === 'reseller') {
      if (products.length === 0) {
        fetchData(false);
      }
    } else {
      // lost-found or thankyou-note only need lightweight store_settings
      getStoreSettingsCached(false).then((settings) => {
        if (settings.store_logo) setStoreLogo(settings.store_logo);
        if (settings.store_name) setStoreName(settings.store_name);
      });
      setLoadingData(false);
    }
  }, [viewMode, products.length, fetchData]);

  // Terpisah dari katalog: bila gagal, toko berjalan seperti biasa tanpa tombol 3D.
  useEffect(() => {
    if (viewMode === 'store' || viewMode === 'profil') void loadProduct3D().then(setProducts3D);
  }, [viewMode]);

  const shelved = useMemo(() => {
    const byId = new Map(forSale.map((p) => [p.id, p]));
    return shelf.flatMap((id) => byId.get(id) ?? []);
  }, [forSale, shelf]);

  // Defer ~5MB Base64 product image hydration until customer actually enters the store catalog
  useEffect(() => {
    if (viewMode === 'store' && products.length > 0) {
      // Foto dimuat sesuai yang terlihat dulu: Sorotan (produk terbaru), lalu rak dari atas.
      hydrateProductImages([...new Set([...forSale.slice(0, 10), ...shelved])]);
    }
  }, [viewMode, products.length, forSale, shelved, hydrateProductImages]);

  // Ajakan di riwayat yang masih kosong: empat barang yang ada stoknya, sebisanya dari kategori berbeda.
  const starters = useMemo(() => {
    const stocked = shelved.filter((p) => !p.coming_soon && getProductTotalStock(p) > 0);
    const oneEach = stocked.filter((p, i) => stocked.findIndex((q) => q.category === p.category) === i);
    return [...new Set([...oneEach, ...stocked])].slice(0, 4);
  }, [shelved]);

  // Di profil cukup foto empat barang itu, bukan seluruh katalog.
  useEffect(() => {
    if (viewMode === 'profil' && customer && starters.length > 0) hydrateProductImages(starters);
  }, [viewMode, customer, starters, hydrateProductImages]);

  useEffect(() => {
    if (viewMode === 'reseller' && reseller.data?.status === 'ready') hydrateProductImages(products);
  }, [viewMode, reseller.data?.status, products, hydrateProductImages]);

  /** Pengaturan 3D yang masih berlaku: minimal satu varian yang ada sekarang punya warna. */
  const setting3D = useCallback((product?: Product | null) => {
    const setting = product && products3D.get(product.id);
    const ids = product?.has_variants ? (product.variants || []).map((v) => v.id) : ['base'];
    return setting && ids.some((id) => variantColors(setting.config, id)) ? setting : undefined;
  }, [products3D]);
  // Produk 3D langsung membuka layar custom, dari jalan mana pun detailnya dibuka.
  const customSetting = detailProduct?.coming_soon ? undefined : setting3D(detailProduct);

  const picks: Pick[] = useMemo(() => picksFor(shelved, noPhoto).map((product) => ({ product })), [shelved, noPhoto]);
  const related: Pick[] = useMemo(() => (detailProduct ? picksFor(shelved, noPhoto, detailProduct).map((product) => ({ product })) : []), [shelved, noPhoto, detailProduct]);

  // Barang yang pernah dibeli. Kosong bila SQL-nya belum dijalankan.
  const buyerId = session.status === 'linked' ? shopper?.id : undefined;
  useEffect(() => {
    setBought([]);
    if (!buyerId || viewMode !== 'store') return;
    let current = true;
    customerAuth.rpc('my_reorder').then(({ data }) => {
      if (current && data) setBought(data);
    });
    return () => { current = false; };
  }, [buyerId, viewMode, createdOrder?.id]);
  const reorder: Pick[] = useMemo(() => bought.flatMap(({ product_id, variant_id }) => {
    const product = forSale.find((p) => p.id === product_id);
    if (!product || product.coming_soon || setting3D(product)) return [];
    const variant = product.variants?.find((v) => v.id === variant_id);
    if (!!product.has_variants !== !!variant || Number((variant || product).stock_quantity) < 1) return [];
    return [{ product, variant }];
  }).slice(0, 6), [bought, forSale, setting3D]);
  const petName = shopper?.pets?.length === 1 ? shopper.pets[0].name : shopper?.pets?.length ? 'anabul Anda' : '';

  // Cart Operations
  const handleAddToCart = useCallback((product: Product, selectedVariant?: ProductVariant) => {
    if (product.coming_soon) return;
    if (setting3D(product)) {
      setDetailProduct(product);
      return;
    }
    const cartItemId = selectedVariant
      ? `${product.id}-${selectedVariant.id}`
      : `${product.id}-base`;

    setCart((prev) => {
      if (variantLeft(prev, product, selectedVariant) < 1) return prev;
      const existing = prev.find((item) => item.id === cartItemId);
      if (existing) {
        return prev.map((item) =>
          item.id === cartItemId ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          id: cartItemId,
          product,
          selectedVariant,
          quantity: 1,
        },
      ];
    });
  }, [setting3D]);

  const handleUpdateQuantity = useCallback((cartItemId: string, delta: number) => {
    setCart((prev) => changeQty(prev, cartItemId, delta));
  }, []);

  const handleCardUpdateQuantity = useCallback(
    (product: Product, delta: number) => {
      handleUpdateQuantity(`${product.id}-base`, delta);
    },
    [handleUpdateQuantity]
  );

  const handleOpenDetail = useCallback((product: Product) => {
    setDetailProduct(product);
  }, []);

  const handleRemoveItem = (cartItemId: string) => {
    setCart((prev) => removeLine(prev, cartItemId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  // Checkout Submission to Supabase
  const handleCheckout = async (notes: string, reward: Reward | null) => {
    if (cart.length === 0) return;
    if (!shopper) {
      openLogin('checkout');
      return;
    }
    // Isi keranjang belum bisa dicocokkan dengan yang masih dijual.
    if (loadingData || products.length === 0) {
      alert('Daftar produk belum terbaca. Muat ulang halaman, lalu coba lagi.');
      return;
    }

    setSubmittingOrder(true);
    try {
      const customOrderId = generateCustomOrderId();
      const subtotal = cart.reduce((sum, item) => {
        const itemPrice = item.selectedVariant
          ? Number(item.selectedVariant.price_adjustment)
          : Number(item.product.base_price);
        return sum + itemPrice * item.quantity;
      }, 0);

      const newOrderData = {
        id: crypto.randomUUID(), // pesanan tidak bisa dibaca kembali tanpa login staf
        custom_order_id: customOrderId,
        source: 'pos',
        status: 'pending',
        subtotal: subtotal,
        shipping_fee: 0,
        total_amount: subtotal,
        recipient_name: shopper.name,
        recipient_phone: shopper.phone,
        recipient_address: shopper.address,
        recipient_province: shopper.province || null,
        recipient_city: shopper.city || null,
        notes: notes || null,
      };

      // 1. Insert order record
      const { error: orderErr } = await supabase.from('orders').insert([newOrderData]);

      if (orderErr) {
        console.error('Checkout insert order error:', orderErr);
        alert('Gagal membuat pesanan: ' + orderErr.message);
        return;
      }

      const createdOrderObj = newOrderData as Order;

      // 2. Insert order_items with variant details
      let used: PointsUsed | null = null;
      if (createdOrderObj?.id) {
        // Kolom hanya dikirim bila ada tag custom; semua baris harus punya kolom yang sama.
        const hasCustom = cart.some((item) => item.customization);
        const orderItemsToInsert = orderLines(cart).map((item) => ({
          order_id: createdOrderObj.id,
          product_id: item.product.id,
          variant_id: item.selectedVariant?.id || null,
          variant_name_snapshot: item.selectedVariant?.variant_name || null,
          quantity: item.quantity,
          price_at_purchase: item.selectedVariant
            ? Number(item.selectedVariant.price_adjustment)
            : Number(item.product.base_price),
          ...(hasCustom ? { customization: item.customization || null } : {}),
        }));

        const { error: itemsErr } = await supabase
          .from('order_items')
          .insert(orderItemsToInsert);

        if (itemsErr) {
          console.warn('Order items insert warning:', itemsErr);
          if (hasCustom) {
            alert(`Pesanan ${customOrderId} sudah tercatat, tetapi nama dan warna tag gagal tersimpan. Mohon hubungi admin via WhatsApp dan sebutkan kode pesanan ini.`);
          }
        }

        // 3. Poin dipasang terakhir. Kalau gagal, pesanannya tetap berlaku dengan harga biasa.
        if (reward && itemsErr) used = { failed: 'Rincian barang gagal tersimpan. Poin Anda tidak berkurang.' };
        else if (reward) {
          const result = await spendPoints(createdOrderObj.id, reward);
          used = result.used;
          if (result.total !== undefined) createdOrderObj.total_amount = result.total;
        }
      }

      // Save summary snapshot before clearing cart
      setLastCartSummary(
        cart.map((item) => {
          const price = item.selectedVariant
            ? Number(item.selectedVariant.price_adjustment)
            : Number(item.product.base_price);
          const label = itemLabel(item.selectedVariant?.variant_name, item.customization);
          const name = label ? `${item.product.name} (${label})` : item.product.name;
          return { name, quantity: item.quantity, price, custom: !!item.customization };
        })
      );

      // Reset cart and open Thank You modal
      setPointsUsed(used);
      if (reward) void points.reload();
      setCreatedOrder(createdOrderObj);
      setPetHint(cart.find((item) => item.customization)?.customization?.name ?? '');
      setPetReminder(false); // baru saja ditanya di layar pesanan
      setPetSaved('');
      setCart([]);
      setIsCartOpen(false);
    } catch (err: any) {
      console.error('Checkout exception:', err);
      alert('Terjadi kesalahan saat memproses pesanan.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  // Filtered Products (memoized to prevent redundant work on unrelated re-renders)
  const inSection = useMemo(() => forSection(shelved, section).filter((p) => !onlyFreezer || freezer.has(p.id)), [shelved, section, onlyFreezer, freezer]);
  const navCategories = useMemo(() => shownCategories(categories, forSection(shelved, section)), [categories, shelved, section]);
  // Kategori yang sedang dibuka tidak ada isinya untuk hewan ini.
  useEffect(() => {
    if (!loadingData && selectedCategoryId && !navCategories.some((c) => c.id === selectedCategoryId)) setSelectedCategoryId(null);
  }, [loadingData, navCategories, selectedCategoryId]);
  const filteredProducts = useMemo(() => {
    const selectedCategory = categories.find((c) => c.id === selectedCategoryId);
    const q = searchQuery.trim().toLowerCase();

    // Pencarian selalu mencari di semua hewan.
    return (q ? shelved : inSection).filter((product) => {
      if (!isProductActive(product)) return false;

      if (selectedCategory && !inCategory(product, selectedCategory)) return false;

      if (q) {
        const matchName = product.name?.toLowerCase().includes(q);
        const matchDesc = product.description?.toLowerCase().includes(q);
        const matchCat = product.category?.toLowerCase().includes(q);
        const title = `${titleOf(product, sections, brands, categories)} ${product.category ?? ''}`.toLowerCase();
        const matchTitle = q.split(/\s+/).every((word) => title.includes(word));
        if (!matchName && !matchDesc && !matchCat && !matchTitle) return false;
      }

      return true;
    });
  }, [shelved, inSection, categories, selectedCategoryId, searchQuery, sections, brands]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      // Tag punya baris sendiri; tombol + dan - di kartu hanya untuk barang biasa.
      if (item.customization) continue;
      map.set(item.product.id, (map.get(item.product.id) || 0) + item.quantity);
    }
    return map;
  }, [cart]);

  // Dedicated standalone view-only QR Pet Tag page (Emergency Tag after scanning physical QR)
  if (viewMode === 'public-tag') {
    return (
      <PublicPetTagPage
        brandName="ShortTail.id"
        storeLogo={storeLogo}
      />
    );
  }

  // Dedicated standalone view-only Anabul Passport public QR page
  if (viewMode === 'public-passport-tag') {
    return (
      <PublicAnabulPassportPage
        brandName="ShortTail.id"
        storeLogo={storeLogo}
      />
    );
  }

  // Profil dan halaman kelola anabul wajib login Google; toko boleh dilihat tamu sampai checkout atau waktunya habis.
  // Tautan yang menyebut pelanggan (?cust=) tetap terbuka.
  const sessionPending =
    session.status === 'loading' || (session.customer !== null && session.customer.id !== customer?.id);
  const managesPets =
    (viewMode === 'anabul-passport' || viewMode === 'lost-found') &&
    !/[?&](cust|customer|phone|member)=/.test(window.location.search);
  const needsLogin = managesPets || viewMode === 'store' || viewMode === 'profil' || viewMode === 'reseller';
  // Tanpa jeda ini reseller sempat melihat toko sebelum dialihkan.
  const openingReseller = isReseller && !reseller.failed && (viewMode === 'store'
    ? autoOpenReseller.current && (!reseller.data || reseller.data.status === 'ready')
    : viewMode === 'reseller' && !reseller.data);
  if ((needsLogin && sessionPending) || openingReseller) {
    return (
      <div role="status" aria-label="Memuat" className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Jaringan putus: pelanggan yang diingat perangkat tetap bisa belanja.
  if ((needsLogin && session.status === 'error' && !customer) || (viewMode === 'reseller' && (session.status === 'error' || reseller.failed))) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-slate-700">Akun Anda tidak bisa dimuat. Periksa koneksi internet.</p>
        <button
          onClick={() => window.location.reload()}
          className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm cursor-pointer"
        >
          Coba lagi
        </button>
        <p className="text-xs text-slate-600">
          <button onClick={handleChangeCustomer} className="font-semibold underline cursor-pointer">
            Keluar
          </button>
          {' · '}
          <a href={WA_HELP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline">
            Chat WhatsApp
          </a>
        </p>
      </div>
    );
  }

  const browsing = viewMode === 'store' && session.status === 'signed_out' && !loginFor;
  if (needsLogin && !browsing && (!shopper || session.status === 'unlinked')) {
    return (
      <>
        <CustomerValidation
          onCustomerValidated={async (validatedCust) =>
            setCustomer(keepLocalPets(await session.link(validatedCust), validatedCust))
          }
          accountEmail={session.email}
          notice={
            viewMode !== 'store'
              ? undefined
              : loginFor === 'checkout'
              ? 'Masuk dulu untuk menyelesaikan pesanan. Isi keranjang Anda tetap tersimpan.'
              : undefined
          }
          onBack={session.status === 'unlinked' ? undefined : navigateToStore}
          remembered={customer}
          onForget={() => setCustomer(null)}
          onSignOut={handleChangeCustomer}
          onOpenPromptModal={() => setIsPromptModalOpen(true)}
          onOpenThankYouNote={navigateToThankYouNote}
          onOpenLostAndFound={navigateToLostAndFound}
          storeLogo={storeLogo}
          storeName={storeName}
        />
        <GeminiPromptModal
          isOpen={isPromptModalOpen}
          onClose={() => setIsPromptModalOpen(false)}
        />
      </>
    );
  }

  if (viewMode === 'reseller') {
    if (reseller.data?.status === 'ready') return (
      <ResellerPage
        key={reseller.data.customer_id}
        data={reseller.data}
        products={products}
        storeLogo={storeLogo}
        onReload={reseller.reload}
        onReloadProducts={() => void fetchData(true)}
        onLeave={navigateToStore}
        onSignOut={handleChangeCustomer}
      />
    );
    if (reseller.data?.status === 'unverified') return (
      <div className="min-h-screen bg-[#FBF9F6] flex flex-col items-center justify-center gap-4 p-6 text-center text-[#262320]">
        <p className="font-editorial text-xl font-semibold">Akun Anda belum diperiksa admin.</p>
        <p className="text-sm text-[#6B635A]">Halaman reseller terbuka setelah admin memastikan akun ini milik toko Anda.</p>
        <a href={RESELLER_WA_URL} target="_blank" rel="noopener noreferrer" className="min-h-11 px-5 inline-flex items-center rounded-xl bg-emerald-700 text-white text-sm font-semibold">Chat WhatsApp admin</a>
        <button type="button" onClick={navigateToStore} className="min-h-11 px-5 text-sm font-semibold underline cursor-pointer">Belanja pribadi</button>
      </div>
    );
    return null; // sedang dikembalikan ke toko
  }

  if (viewMode === 'anabul-passport') {
    return (
      <AnabulPassportPage
        customer={customer}
        onCustomerUpdate={(updatedCust) => setCustomer(updatedCust)}
        onOpenCheckMember={() => {
          setViewMode('store');
        }}
        onBackToStore={managesPets ? navigateToProfile : navigateToStore}
        storeLogo={storeLogo}
        brandName="ShortTail.id"
      />
    );
  }

  if (viewMode === 'lost-found') {
    return (
      <LostAndFoundPage
        customer={customer}
        onCustomerUpdate={(updatedCust) => setCustomer(updatedCust)}
        onOpenCheckMember={() => {
          setViewMode('store');
        }}
        onBackToStore={managesPets ? navigateToProfile : navigateToStore}
        storeLogo={storeLogo}
        brandName="ShortTail.id"
      />
    );
  }

  if (viewMode === 'thankyou-note') {
    return (
      <ThankYouNotePage
        onBackToStore={navigateToStore}
        storeLogo={storeLogo}
        brandName="ShortTail.id"
      />
    );
  }

  const cartTotalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const sleeping = sections?.find((s) => s.type === section && !s.is_active); // hewan terpilih masih Coming Soon
  const browsingAll = !selectedCategoryId && !searchQuery.trim() && !onlyFreezer && !sleeping;
  // Di halaman depan jumlah barang sudah tampil di kepala halaman dan menu bawah, supaya denah tidak tertutup.
  const cartBar = cartTotalItems > 0 && (
        <div data-mengambang className="sticky bottom-4 max-sm:bottom-[76px] z-20 max-w-lg mx-auto px-4 space-y-2">
          {!shopper && !inviteClosed && (
            <div className="bg-white border border-emerald-200 rounded-2xl shadow-xl py-2 pl-4 pr-2 flex items-center gap-2 text-xs text-[#4B453F]">
              <p className="flex-1">Masuk sekarang supaya data pengiriman terisi otomatis.</p>
              <button
                type="button"
                onClick={() => openLogin('toko')}
                className="min-h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => setInviteClosed(true)}
                aria-label="Tutup ajakan masuk"
                className="w-10 h-10 flex items-center justify-center text-[#7A7268] hover:text-[#262320] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <motion.button
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            onClick={() => setIsCartOpen(true)}
            className="w-full bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white p-3.5 rounded-2xl shadow-xl flex items-center justify-between cursor-pointer border border-slate-700"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="text-left">
                <div className="text-xs text-slate-300 font-medium">
                  {cartTotalItems} Item Dalam Keranjang
                </div>
                <div className="text-sm font-extrabold text-white">
                  Lihat Keranjang
                </div>
              </div>
            </div>

            <div className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-colors">
              Checkout &rarr;
            </div>
          </motion.button>
        </div>
      );
  const resellerMember = reseller.data?.status === 'ready' || reseller.data?.status === 'unverified';
  const next = related.slice(0, 3);
  const openReseller = resellerMember ? navigateToReseller : () => setIsResellerModalOpen(true);
  // Di halaman depan isinya tampil di kartu atas denah. Tautan privasi di sana wajib bagi login Google.
  const footer = (
    <footer className={`flex flex-wrap items-center gap-x-3 text-[11px] leading-snug ${profileOpen ? 'mt-12 px-4 sm:px-5 py-1.5 border-t border-[#E8E0D5] text-[#5C554D]' : ''}`}>
      {profileOpen && <p>ShortTail.id adalah toko online camilan, perlengkapan, dan tag nama untuk anabul.</p>}
      <a href="/kebijakan-privasi.html" className="py-1 font-semibold underline">Kebijakan Privasi</a>
      <Menu trigger="Tentang toko" buttonClass="py-1 font-semibold underline cursor-pointer" place={`${profileOpen ? 'bottom-full left-0 max-sm:-left-24 mb-2 origin-bottom-left max-sm:origin-bottom' : 'top-full -left-26 mt-1 origin-top'} w-72 p-4 space-y-2 text-xs leading-relaxed`}>
          <p>Akun Google hanya dipakai untuk mengenali Anda saat masuk, supaya bisa memesan, melihat riwayat pesanan, dan mengisi data anabul.</p>
          <button type="button" onClick={navigateToThankYouNote} className="min-h-10 flex items-center gap-1.5 font-semibold text-emerald-800 hover:underline cursor-pointer">
            <Heart className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
            Thank You Note
          </button>
          <button type="button" onClick={() => setIsResellerModalOpen(true)} className="min-h-10 flex items-center gap-1.5 font-semibold text-[#262320] hover:underline cursor-pointer">
            <Building2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            Pendaftaran Kemitraan Reseller
          </button>
          <a href="/produk" className="min-h-10 flex items-center font-semibold text-emerald-800 hover:underline">Semua produk dan harga</a>
          <a href="/tanya-jawab" className="min-h-10 flex items-center font-semibold text-emerald-800 hover:underline">Tanya jawab</a>
          <p>&copy; {new Date().getFullYear()} ShortTail.id</p>
      </Menu>
    </footer>
  );

  return (
    <div className="min-h-dvh max-sm:pb-[calc(3.875rem+max(0px,env(safe-area-inset-bottom)-0.375rem))] overflow-x-clip bg-[#FBF9F6] text-[#262320] font-sans flex flex-col justify-between selection:bg-emerald-100 selection:text-emerald-900">
      <div className="flex-1 flex flex-col">
        {/* Navigation Bar */}
        <Navbar
          customer={shopper}
          onLogin={() => openLogin('toko')}
          categories={navCategories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={openCatalog}
          catalogOpen={catalogShown}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (!q) return;
            setCatalogOpen(true);
            if (profileOpen) navigateToStore();
          }}
          cartCount={cartTotalItems}
          onOpenCart={() => setIsCartOpen(true)}
          onSignOut={handleChangeCustomer}
          profileOpen={profileOpen}
          onToggleProfile={profileOpen ? navigateToStore : navigateToProfile}
          onHome={goHome}
          storeLogo={storeLogo}
          storeName={storeName}
          points={points.mine?.points ?? null}
        />


        {/* Main Content Area */}
        {profileOpen && shopper ? (
          <CustomerProfile
            key={shopper.id}
            customer={shopper}
            // Keluar atau anabul yang disimpan selagi alamat dikirim tidak boleh ditimpa data lama.
            onUpdate={(fields) => setCustomer((prev) => (prev && prev.id === shopper.id ? { ...prev, ...fields } : prev))}
            lastOrderId={createdOrder?.id}
            onShop={() => openCatalog(null)}
            onOpenReseller={resellerMember ? navigateToReseller : undefined}
            onSignOut={handleChangeCustomer}
            points={points.mine}
            nickname={nickname}
            starters={starters.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                quantityInCart={cartQtyByProductId.get(product.id) || 0}
                onAddToCart={handleAddToCart}
                onUpdateQuantity={handleCardUpdateQuantity}
                onOpenDetail={handleOpenDetail}
              />
            ))}
          />
        ) : (
        <main className="flex-1 flex flex-col">
          {/* Di HP dan tablet panel menutupi seluruh denah, jadi denahnya diberhentikan. */}
          <div className={`flex-1 flex flex-col ${catalogShown ? 'max-lg:hidden lg:[--panel:min(720px,56vw)]' : 'sm:[--sudut:220px]'}`}>
            <ShortTailFamily
              ready={!loadingData}
              logo={storeLogo}
              footer={footer}
              invite={browsing && !welcome && points.program && <PointsHint program={points.program} onLogin={navigateToProfile} />}
              owner={buyerId}
              categories={categories}
              products={forSale}
              sections={sections}
              freezer={freezer}
              onCatalog={openCatalog}
              onHelp={() => handleOpenWhatsAppChat()}
              onCart={() => setIsCartOpen(true)}
            />
          </div>

          {catalogShown && (
          <div
            key={`${selectedCategoryId}|${onlyFreezer}`}
            ref={catalogRef}
            data-katalog
            role="region"
            aria-label="Produk"
            tabIndex={-1}
            onKeyDown={(e) => { if (e.key === 'Escape') closeCatalog(); }}
            className="fixed z-20 inset-x-0 bottom-0 top-14 sm:top-16 lg:left-auto lg:w-[min(720px,56vw)] overflow-y-auto overscroll-contain bg-[#FBF9F6] outline-none lg:border-l lg:border-[#E5DDD2] lg:shadow-2xl"
          >
          <div className="sticky top-0 z-40 flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-[#E8E0D5] bg-[#FBF9F6]">
            <div className="min-w-0 flex-1">
                <h3 id="judul-katalog" className="font-editorial text-xl sm:text-2xl leading-tight truncate font-semibold text-[#262320] tracking-tight">
                  {selectedCategoryId
                    ? categories.find((c) => c.id === selectedCategoryId)?.name || 'Kategori Terpilih'
                    : onlyFreezer ? 'Freezer' : 'Koleksi Lengkap'}
                </h3>
                <p className="text-xs text-[#7A7268] tabular-nums mt-0.5">
                  Menampilkan {filteredProducts.length} dari {forSale.length} produk
                </p>
              </div>

              <button
                onClick={() => fetchData(true)}
                disabled={loadingData}
                aria-busy={loadingData}
                className="flex items-center space-x-1.5 text-xs font-semibold text-[#4B453F] hover:text-emerald-800 bg-white hover:bg-[#F5F1EB] border border-[#E5DDD2] px-3.5 py-2 rounded-xl transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 `} />
                <span className="hidden sm:inline">Refresh Produk</span>
              </button>
              <button type="button" onClick={closeCatalog} aria-label="Tutup produk" className="w-11 h-11 -mr-2 shrink-0 flex items-center justify-center rounded-xl text-[#4B453F] hover:bg-[#EDE6DC] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
          </div>
          <div className="px-4 sm:px-6 py-5 max-sm:pb-24 space-y-8">
          {sections && sections.length > 1 && !searchQuery.trim() && <PetSectionPicker sections={sections} value={section} onPick={pickSection} />}

          {petReminder && (petSaved || (petless && petHint !== null)) && (
            <PetInvite saved={petSaved} onOpen={() => setPetFormOpen(true)} onClose={() => setPetReminder(false)} />
          )}

          {browsingAll && (
            <ProductPicks title={petName ? `Beli lagi untuk ${petName}` : 'Beli lagi'} picks={reorder.filter((p) => forSection([p.product], section).length)} cart={cart} onOpen={handleOpenDetail} onAdd={handleAddToCart} wide />
          )}

          {/* 3D Stacked Polaroid Carousel (auto-loaded from live active catalog) */}
          {browsingAll && !loadingData && inSection.length > 0 && (
            <FeaturedProductCarousel
              products={forSection(forSale, section)}
              onOpenDetail={handleOpenDetail}
              onAddToCart={handleAddToCart}
            />
          )}

          {/* Catalog Section */}
          <section aria-labelledby="judul-katalog" className="space-y-6">
            {/* Loading State */}
            {loadingData ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-4 sm:gap-5">
                {[...Array(10)].map((_, i) => (
                  <div
                    key={i}
                    className="bg-white rounded-[22px] border border-[#EAE3D8] p-3 space-y-3 animate-pulse"
                  >
                    <div className="bg-[#EFE9DF] aspect-square rounded-[14px] w-full" />
                    <div className="h-3 bg-[#EFE9DF] rounded w-1/2" />
                    <div className="h-4 bg-[#EFE9DF] rounded w-4/5" />
                    <div className="h-8 bg-[#EFE9DF] rounded-xl w-full mt-2" />
                  </div>
                ))}
              </div>
            ) : dataError ? (
              /* Error State */
              <div className="bg-rose-50/80 border border-rose-200 rounded-3xl p-8 text-center text-rose-800 space-y-3 max-w-md mx-auto my-12">
                <div className="w-12 h-12 bg-rose-100 rounded-full flex items-center justify-center mx-auto text-rose-600 font-bold">
                  !
                </div>
                <h4 className="font-bold text-base">{dataError}</h4>
                <button
                  onClick={() => fetchData(true)}
                  className="px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : filteredProducts.length === 0 && sleeping && !searchQuery.trim() ? (
              <div className="bg-white rounded-3xl border border-[#EAE3D8] p-10 text-center space-y-4 max-w-md mx-auto mt-8">
                <p className="inline-block px-3 py-1 rounded-lg bg-amber-100 text-amber-900 text-sm font-bold">Coming Soon</p>
                <h4 className="font-editorial font-semibold text-[#262320] text-lg">Produk {sleeping.label.toLowerCase()} segera hadir</h4>
                <button type="button" onClick={() => handleOpenWhatsAppChat(null, `Halo kak, kapan produk ${sleeping.label.toLowerCase()} tersedia?`)} className="min-h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">Tanya WA</button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="space-y-8">
              <div className="bg-white rounded-3xl border border-[#EAE3D8] p-12 text-center text-[#6B635A] space-y-3 max-w-md mx-auto mt-12">
                <div className="w-16 h-16 rounded-full bg-[#F5F1EB] flex items-center justify-center mx-auto text-[#AEA498]">
                  <Package className="w-8 h-8" />
                </div>
                <h4 className="font-editorial font-semibold text-[#262320] text-lg">Tidak Ada Produk Ditemukan</h4>
                <p className="text-xs text-[#7A7268]">
                  Coba kata kunci pencarian lain atau pilih kategori yang berbeda.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategoryId(null);
                    setOnlyFreezer(false);
                    pickSection(null);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Reset Filter
                </button>
                {searchQuery.trim() && (
                  <a
                    href={`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(`Halo kak, apakah ada "${searchQuery.trim()}"?`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block py-2.5 text-xs font-semibold text-emerald-800 underline break-words"
                  >
                    Tanya admin: apakah ada "{searchQuery.trim()}"?
                  </a>
                )}
              </div>
              <ProductPicks title="Yang tersedia sekarang" picks={picks} cart={cart} onOpen={handleOpenDetail} onAdd={handleAddToCart} wide />
              </div>
            ) : (
              /* Product Grid with Polaroid 3D Hover Tilt Cards */
              <motion.div
                key={`${selectedCategoryId || 'all'}|${section}`}
                initial={{ opacity: 0.65, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-4 sm:gap-5"
              >
                {filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    quantityInCart={cartQtyByProductId.get(product.id) || 0}
                    onAddToCart={handleAddToCart}
                    onUpdateQuantity={handleCardUpdateQuantity}
                    onOpenDetail={handleOpenDetail}
                  />
                ))}
              </motion.div>
            )}
            {!loadingData && filteredProducts.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-4 text-sm text-[#6B635A]">
                <p>Belum ketemu?</p>
                <button type="button" onClick={() => catalogRef.current?.scrollTo({ top: 0 })} className="min-h-11 px-4 rounded-xl border border-[#E5DDD2] bg-white hover:bg-[#F5F1EB] font-semibold text-[#4B453F] cursor-pointer">
                  Kembali ke atas
                </button>
                <button type="button" onClick={() => handleOpenWhatsAppChat()} className="min-h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-semibold text-white cursor-pointer">
                  Tanya admin
                </button>
              </div>
            )}
          </section>

          {/* Reseller Editorial Note Strip */}
          <section className="bg-[#F3EDE3] border border-[#E5DDD2] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <h4 className="font-editorial text-base sm:text-lg font-semibold text-[#262320] leading-snug">
                  Ingin menjadi reseller{' '}
                  <a
                    href="https://shorttail.id"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-800 hover:underline"
                    title="Website Resmi ShortTail.id"
                  >
                    ShortTail.id
                  </a>
                  ?
                </h4>
                <p className="text-xs text-[#6B635A] leading-relaxed">
                  Tersedia harga grosir khusus untuk{' '}
                  <strong className="text-[#262320]">Brand ShortTail.id</strong> maupun{' '}
                  <strong className="text-[#262320]">White Label</strong>.
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsResellerModalOpen(true)}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-xs px-5 py-2.5 rounded-xl transition-colors shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Building2 className="w-4 h-4" />
              <span>Daftar Reseller</span>
            </button>
          </section>
          </div>
          {cartBar}
          </div>
          )}
        </main>
        )}
      </div>

      {profileOpen && cartBar}

      {/* Floating WhatsApp Chat Action Button */}
      {!catalogShown && <div data-mengambang className="max-sm:hidden fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2">
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => handleOpenWhatsAppChat()}
          className="bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 hover:from-emerald-500 hover:to-teal-700 text-white font-extrabold p-3.5 sm:px-4 sm:py-3.5 rounded-full shadow-2xl flex items-center space-x-2 border border-emerald-400/40 cursor-pointer group"
          title="Chat Admin WA (Tanya Detail / Tempel Link)"
        >
          <div className="relative">
            <MessageSquare className="w-5 h-5 text-emerald-100" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full animate-ping" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full" />
          </div>
          <span className="text-xs sm:text-sm hidden sm:inline font-extrabold tracking-tight">
            Tanya Admin WA
          </span>
        </motion.button>
        <button type="button" onClick={openReseller} className="h-10 px-4 rounded-full border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold shadow-lg flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
          <Building2 className="w-4 h-4" aria-hidden="true" />
          {resellerMember ? 'Halaman Reseller' : 'Daftar jadi reseller'}
        </button>
      </div>}

      <BottomNav
        profileOpen={profileOpen}
        cartCount={cartTotalItems}
        onShop={goHome}
        resellerMember={resellerMember}
        onReseller={openReseller}
        onCart={() => setIsCartOpen(true)}
        onChat={() => handleOpenWhatsAppChat()}
        onAccount={() => {
          if (!shopper) openLogin('toko');
          else if (profileOpen) window.scrollTo({ top: 0, behavior: 'smooth' });
          else navigateToProfile();
        }}
        points={points.mine?.points ?? null}
      />

      {profileOpen && footer}

      {/* Product Detail Modal */}

      <ProductDetailModal
        title={detailProduct ? titleOf(detailProduct, sections, brands, categories) : ''}
        suits={detailProduct ? suitsLabel(detailProduct, sections) : ''}
        frozen={!!detailProduct && freezer.has(detailProduct.id)}
        product={customSetting ? null : detailProduct}
        cart={cart}
        onClose={() => setDetailProduct(null)}
        onAddToCart={handleAddToCart}
        onUpdateQuantity={handleUpdateQuantity}
        onOpenWhatsAppChat={(p) => handleOpenWhatsAppChat(p)}
        picks={
          <ProductPicks
            title={detailProduct && getProductTotalStock(detailProduct) > 0 ? 'Mungkin anabul Anda juga suka' : 'Penggantinya yang masih ada'}
            picks={related}
            onOpen={handleOpenDetail}
          />
        }
        nextPicks={
          <ProductPicks
            title={next.length > 0 && next.every((p) => p.product.category === detailProduct?.category) ? `${detailProduct?.category} lain untuk anabul Anda` : 'Mungkin anabul Anda juga suka'}
            picks={next}
            cart={cart}
            onOpen={handleOpenDetail}
            onAdd={handleAddToCart}
          />
        }
        onOpenCart={() => { setDetailProduct(null); setIsCartOpen(true); }}
      />

      {detailProduct && customSetting && (
        <Custom3DModal
          key={detailProduct.id}
          product={detailProduct}
          title={titleOf(detailProduct, sections, brands, categories)}
          setting={customSetting}
          modelUrl={modelUrl(customSetting.model_path)}
          petName={shopper?.pets?.find((pet) => pet.name?.trim())?.name.trim()}
          cart={cart}
          onAdd={(variant, customization, addons) => {
            setCart((prev) => addTag(prev, detailProduct, variant, customization, addons));
            setDetailProduct(null);
            setIsCartOpen(true);
          }}
          onOpenWhatsAppChat={handleOpenWhatsAppChat}
          onClose={() => setDetailProduct(null)}
        />
      )}

      {dropped.length > 0 && (
        <div role="alert" className="fixed z-[70] inset-x-4 top-4 max-w-md mx-auto flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 pr-2 text-sm text-amber-950 shadow-xl">
          <p className="flex-1 break-words">{dropped.join(', ')} dikeluarkan dari keranjang karena belum dijual.</p>
          <button type="button" onClick={() => setDropped([])} aria-label="Tutup pemberitahuan" className="w-11 h-11 -my-2 shrink-0 flex items-center justify-center rounded-xl hover:bg-amber-100 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cart={cart}
        picks={
          <ProductPicks
            title="Mulai dari sini"
            picks={picks}
            cart={cart}
            onOpen={(product) => { setIsCartOpen(false); handleOpenDetail(product); }}
            onAdd={(product, variant) => { if (setting3D(product)) setIsCartOpen(false); handleAddToCart(product, variant); }}
          />
        }
        customer={shopper}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onCheckout={handleCheckout}
        submitting={submittingOrder}
        points={points.mine}
        program={points.program}
        nickname={nickname}
      />

      {/* Thank You Checkout Confirmation Modal */}
      {shopper && (
        <CheckoutModal
          order={createdOrder}
          customer={shopper}
          cartSummary={lastCartSummary}
          onClose={() => setCreatedOrder(null)}
          onOpenThankYouNote={navigateToThankYouNote}
          pointsUsed={pointsUsed}
          earnsPoints={!!points.mine}
          petInvite={(petless || petSaved) && <PetInvite saved={petSaved} onOpen={() => setPetFormOpen(true)} />}
        />
      )}

      {petFormOpen && shopper && (
        <PetDialog
          customerId={shopper.id}
          suggestedName={splitLines(petHint ?? '').join(' ')}
          photoRequired
          onClose={() => setPetFormOpen(false)}
          onSaved={(pets, message) => {
            setPetFormOpen(false);
            setPetSaved(message);
            setCustomer((prev) => (prev && prev.id === shopper.id ? { ...prev, pets } : prev));
          }}
        />
      )}

      {(points.mine || points.program) && <MascotDrawing />}
      {!!points.mine?.added && pageSeen && !isCartOpen && !createdOrder && !detailProduct && !petFormOpen && !isWhatsAppChatOpen && (
        <CoinPopup added={points.mine.added} name={nickname} onClose={points.coinsSeen} />
      )}
      {points.mine && !points.mine.added && session.customer && pageSeen && !loadingData && !catalogShown && !isCartOpen && !createdOrder && !detailProduct && !petFormOpen && !isWhatsAppChatOpen && (viewMode === 'store' || viewMode === 'profil') && (
        <PointsTour key={session.customer.id} mine={points.mine} customerId={session.customer.id} page={viewMode} onPage={setViewMode} />
      )}

      {browsing && welcome && pageSeen && (
        <WelcomeCard onLogin={() => { setWelcome(false); navigateToProfile(); }} onClose={() => setWelcome(false)} />
      )}

      {/* WhatsApp Admin Direct Inquiry Modal */}
      <WhatsAppChatModal
        isOpen={isWhatsAppChatOpen}
        onClose={() => setIsWhatsAppChatOpen(false)}
        products={forSale.filter((p) => !p.coming_soon)}
        customer={shopper}
        initialProduct={whatsAppInitialProduct}
        initialLinkOrText={whatsAppInitialText}
      />

      {/* Reseller Registration Modal */}
      <ResellerModal
        isOpen={isResellerModalOpen}
        onClose={() => setIsResellerModalOpen(false)}
        customer={shopper}
      />

      {/* Google Gemini Specification Prompt Modal */}

      <GeminiPromptModal
        isOpen={isPromptModalOpen}
        onClose={() => setIsPromptModalOpen(false)}
      />
    </div>
  );
}
