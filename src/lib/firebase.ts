import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
  type PopupRedirectResolver,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

interface InternalPopupConsumer {
  pendingPromise: unknown;
  pollId: number | null;
  onAuthEvent: (event: unknown) => Promise<void>;
  resolve: (cred: unknown) => void;
  reject: (err: unknown) => void;
}

interface InternalAuthEventManager {
  registerConsumer: (consumer: InternalPopupConsumer) => void;
  unregisterConsumer: (consumer: InternalPopupConsumer) => void;
}

interface InternalBrowserResolverInstance {
  _redirectPersistence: unknown;
  _completeRedirectFn: unknown;
  _overrideRedirectResult: unknown;
  iframes?: Record<
    string,
    {
      send?: (
        event: string,
        data: Record<string, unknown>,
        cb: (result: Array<Record<string, unknown>> | undefined) => void,
        filter?: unknown,
      ) => void;
    }
  >;
  _initialize(authInstance: unknown): Promise<InternalAuthEventManager>;
  _openPopup(...args: unknown[]): Promise<unknown>;
  _openRedirect(...args: unknown[]): Promise<never>;
  _originValidation(authInstance: unknown): Promise<void>;
  _isIframeWebStorageSupported(authInstance: unknown, cb: (supported: boolean) => void): void;
  _shouldInitProactively: boolean;
}

type ResolverConstructor = new () => InternalBrowserResolverInstance;

function createSafePopupResolverClass(): PopupRedirectResolver {
  const BaseCtor = browserPopupRedirectResolver as unknown as ResolverConstructor;
  if (typeof BaseCtor !== 'function') {
    return browserPopupRedirectResolver;
  }

  const wrappedManagers = new WeakSet<object>();

  class SafeBrowserPopupRedirectResolver extends BaseCtor {
    override async _initialize(authInstance: unknown): Promise<InternalAuthEventManager> {
      const manager = await super._initialize(authInstance);
      if (manager && !wrappedManagers.has(manager)) {
        wrappedManagers.add(manager);
        const origRegister = manager.registerConsumer.bind(manager);
        manager.registerConsumer = (consumer: InternalPopupConsumer) => {
          if (consumer && !(consumer as { __udosoGuarded?: boolean }).__udosoGuarded) {
            (consumer as { __udosoGuarded?: boolean }).__udosoGuarded = true;
            const origOnAuthEvent = consumer.onAuthEvent.bind(consumer);
            const origResolve = consumer.resolve.bind(consumer);
            const origReject = consumer.reject.bind(consumer);

            consumer.resolve = (cred: unknown) => {
              if (!consumer.pendingPromise) return;
              origResolve(cred);
            };

            consumer.reject = (err: unknown) => {
              if (!consumer.pendingPromise) return;
              origReject(err);
            };

            consumer.onAuthEvent = async (event: unknown) => {
              if (consumer.pollId !== null) {
                window.clearTimeout(consumer.pollId);
                consumer.pollId = null;
              }
              if (!consumer.pendingPromise) return;
              await origOnAuthEvent(event);
            };
          }
          origRegister(consumer);
        };
      }
      return manager;
    }

    override _isIframeWebStorageSupported(
      authInstance: unknown,
      cb: (supported: boolean) => void,
    ): void {
      const key =
        typeof (authInstance as { _key?: () => string })?._key === 'function'
          ? (authInstance as { _key: () => string })._key()
          : '';
      const iframe = key ? this.iframes?.[key] : undefined;
      const gapiFilter = (
        window as unknown as {
          gapi?: { iframes?: { CROSS_ORIGIN_IFRAMES_FILTER?: unknown } };
        }
      ).gapi?.iframes?.CROSS_ORIGIN_IFRAMES_FILTER;

      if (iframe && typeof iframe.send === 'function') {
        iframe.send(
          'webStorageSupport',
          { type: 'webStorageSupport' },
          (result) => {
            const isSupported = result?.[0]?.webStorageSupport;
            if (isSupported !== undefined) {
              cb(!!isSupported);
            }
          },
          gapiFilter,
        );
        return;
      }

      try {
        super._isIframeWebStorageSupported(authInstance, cb);
      } catch {
        cb(true);
      }
    }
  }

  return SafeBrowserPopupRedirectResolver as unknown as PopupRedirectResolver;
}

const app = initializeApp(firebaseConfig);

function createFirestoreDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db: Firestore = createFirestoreDb();
export const safePopupResolver: PopupRedirectResolver = createSafePopupResolverClass();

function createFirebaseAuth(): Auth {
  try {
    return initializeAuth(app, {
      popupRedirectResolver: safePopupResolver,
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth: Auth = createFirebaseAuth();
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function emailToSlug(email: string): string {
  const clean = email.trim().toLowerCase();
  let hex = '';
  for (let i = 0; i < clean.length; i += 1) {
    hex += clean.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return `e_${hex}`.slice(0, 120);
}
