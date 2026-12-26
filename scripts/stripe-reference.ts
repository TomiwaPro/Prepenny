// Stripe's API reference, for the version PrePenny pins (2026-11-18.endive),
// as far as scripts/stripe-prices.ts and the billing function use it: what
// each request may send, what it must send, and the values Stripe takes. The
// tests' stand-ins for Stripe refuse what Stripe would, with Stripe's own
// words, so a field Stripe refuses fails here first, not on main (D781).
//
// Read on 5 Dec 2026 from docs.stripe.com/api (the reference showed
// 2026-11-18.endive): products/create and list, prices/create and list,
// customer_portal/configurations/create, update and list. Read there on
// 6 Dec 2026 for step 5c: checkout/sessions/create (with subscription_data,
// line_items and wallet_options opened up) and expire,
// payment_method_configurations/create, subscriptions/retrieve and update,
// invoices/list and void, charges/list, customers/list_payment_methods and
// webhook_endpoints/list and update. Read there on 26 Dec 2026 for step 5d:
// checkout/sessions/create's line_items.price_data and payment_intent_data,
// and subscriptions/update's items. An object whose insides PrePenny never
// sends is "loose": taken, but not looked into.
//
// Only the tests use this file, and stripe-prices.ts for its list of the
// ways to pay a payment method setting can switch off. It sends nothing
// anywhere.

export type Spec =
  | { readonly type: 'string'; readonly required?: true; readonly values?: readonly string[] }
  | { readonly type: 'boolean'; readonly required?: true }
  | {
      readonly type: 'integer';
      readonly required?: true;
      readonly least?: number;
      readonly most?: number;
    }
  | { readonly type: 'map'; readonly required?: true }
  | { readonly type: 'loose'; readonly required?: true }
  | {
      readonly type: 'array';
      readonly required?: true;
      readonly of: Spec;
      readonly most?: number;
    }
  | { readonly type: 'object'; readonly required?: true; readonly fields: Fields };

type Fields = Readonly<Record<string, Spec>>;

const text: Spec = { type: 'string' };
const yesNo: Spec = { type: 'boolean' };
const loose: Spec = { type: 'loose' };
const map: Spec = { type: 'map' };
const oneOf = (...values: string[]): Spec => ({ type: 'string', values });
const list = (of: Spec, most?: number): Spec =>
  most === undefined ? { type: 'array', of } : { type: 'array', of, most };
const group = (fields: Fields): Spec => ({ type: 'object', fields });
const needed = (spec: Spec): Spec => ({ ...spec, required: true });
const whole = (least?: number, most?: number): Spec => ({
  type: 'integer',
  ...(least === undefined ? {} : { least }),
  ...(most === undefined ? {} : { most }),
});

/** Every request can ask for parts of the answer to be expanded. */
const EVERY_REQUEST: Fields = { expand: list(text) };
const PAGES: Fields = {
  ending_before: text,
  limit: whole(1, 100),
  starting_after: text,
};

/** features, on create (`creating`) or update: the two differ in what's required. */
function portalFeatures(creating: boolean): Spec {
  const enabled = creating ? needed(yesNo) : yesNo;
  return group({
    customer_update: group({
      enabled,
      allowed_updates: list(oneOf('address', 'email', 'name', 'phone', 'shipping', 'tax_id')),
    }),
    invoice_history: group({ enabled: needed(yesNo) }),
    payment_method_update: group({ enabled: needed(yesNo), payment_method_configuration: text }),
    subscription_cancel: group({
      enabled,
      // Optional, but once sent, its options are required on create, even
      // with enabled false: the error the Database workflow met on 5 Dec 2026.
      cancellation_reason: group({
        enabled: needed(yesNo),
        options: (creating ? needed : (spec: Spec) => spec)(
          list(
            oneOf(
              'customer_service',
              'low_quality',
              'missing_features',
              'other',
              'switched_service',
              'too_complex',
              'too_expensive',
              'unused',
            ),
          ),
        ),
        feedback_options: list(text),
      }),
      mode: oneOf('at_period_end', 'immediately'),
      proration_behavior: oneOf('always_invoice', 'create_prorations', 'none'),
    }),
    subscription_pause: group({
      duration: group({
        type: needed(oneOf('indefinite', 'interval_options')),
        interval_options: list(
          group({
            interval: needed(oneOf('day', 'month', 'week', 'year')),
            interval_count: whole(1),
          }),
        ),
      }),
      enabled: yesNo,
    }),
    subscription_update: group({
      enabled,
      billing_cycle_anchor: oneOf('now', 'unchanged'),
      default_allowed_updates: list(oneOf('price', 'promotion_code', 'quantity')),
      products: list(
        group({
          prices: needed(list(text)),
          product: needed(text),
          adjustable_quantity: group({
            enabled: needed(yesNo),
            maximum: whole(0),
            minimum: whole(0),
          }),
        }),
        10,
      ),
      proration_behavior: oneOf('always_invoice', 'create_prorations', 'none'),
      schedule_at_period_end: group({
        conditions: list(
          group({ type: needed(oneOf('decreasing_item_amount', 'shortening_interval')) }),
        ),
      }),
      // "Defaults to a value of `end_trial` if you don't set it during creation."
      trial_update_behavior: oneOf('continue_trial', 'end_trial'),
    }),
  });
}

/** Every kind of payment Checkout knows, as allowed_payment_method_types lists them. */
export const PAYMENT_METHOD_TYPES = [
  'acss_debit',
  'affirm',
  'afterpay_clearpay',
  'alipay',
  'alma',
  'amazon_pay',
  'au_becs_debit',
  'bacs_debit',
  'bancontact',
  'billie',
  'bizum',
  'blik',
  'boleto',
  'card',
  'cashapp',
  'crypto',
  'customer_balance',
  'eps',
  'fpx',
  'giropay',
  'grabpay',
  'ideal',
  'kakao_pay',
  'klarna',
  'konbini',
  'kr_card',
  'link',
  'mb_way',
  'mobilepay',
  'multibanco',
  'naver_pay',
  'nz_bank_account',
  'oxxo',
  'p24',
  'pay_by_bank',
  'payco',
  'paynow',
  'paypal',
  'paypay',
  'payto',
  'pix',
  'promptpay',
  'revolut_pay',
  'samsung_pay',
  'satispay',
  'scalapay',
  'sepa_debit',
  'sequra',
  'sofort',
  'sunbit',
  'swish',
  'twint',
  'upi',
  'us_bank_account',
  'wechat_pay',
  'wero',
  'zip',
] as const;

/**
 * Every kind of payment a payment method configuration can switch on or off,
 * as payment_method_configurations/create lists them.
 */
export const CONFIGURABLE_METHODS = [
  'acss_debit',
  'affirm',
  'afterpay_clearpay',
  'alipay',
  'alma',
  'amazon_pay',
  'apple_pay',
  'apple_pay_later',
  'au_becs_debit',
  'bacs_debit',
  'bancontact',
  'billie',
  'bizum',
  'blik',
  'boleto',
  'card',
  'cartes_bancaires',
  'cashapp',
  'crypto',
  'customer_balance',
  'eps',
  'fpx',
  'fr_meal_voucher_conecs',
  'giropay',
  'google_pay',
  'grabpay',
  'ideal',
  'jcb',
  'kakao_pay',
  'klarna',
  'konbini',
  'kr_card',
  'link',
  'mb_way',
  'mobilepay',
  'multibanco',
  'naver_pay',
  'nz_bank_account',
  'oxxo',
  'pay_by_bank',
  'payco',
  'paynow',
  'paypal',
  'paypay',
  'payto',
  'pix',
  'promptpay',
  'revolut_pay',
  'samsung_pay',
  'satispay',
  'scalapay',
  'sepa_debit',
  'sequra',
  'sofort',
  'sunbit',
  'swish',
  'twint',
  'upi',
  'us_bank_account',
  'wechat_pay',
  'wero',
  'zip',
] as const;

/** Each kind's display_preference[preference]: "none" follows the default, "off" or "on". */
function paymentMethodPreferences(): Fields {
  const each = group({ display_preference: group({ preference: oneOf('none', 'off', 'on') }) });
  return Object.fromEntries(CONFIGURABLE_METHODS.map((one) => [one, each]));
}

interface Endpoint {
  readonly fields: Fields;
  /** Rules the reference states in words rather than as "required". */
  readonly also?: (given: Tree, now: number) => string | null;
}

/** The requests stripe-prices.ts makes, by method and path ({id} for an id). */
export const REFERENCE: Readonly<Record<string, Endpoint>> = {
  'GET /v1/products': {
    fields: {
      ...EVERY_REQUEST,
      ...PAGES,
      active: yesNo,
      created: loose,
      ids: list(text),
      shippable: yesNo,
      url: text,
    },
  },
  'POST /v1/products': {
    fields: {
      ...EVERY_REQUEST,
      name: needed(text),
      active: yesNo,
      default_price_data: loose,
      description: text,
      id: text,
      images: list(text, 8),
      marketing_features: loose,
      metadata: map,
      package_dimensions: loose,
      shippable: yesNo,
      statement_descriptor: text,
      tax_code: text,
      tax_details: loose,
      unit_label: text,
      url: text,
    },
  },
  'GET /v1/prices': {
    fields: {
      ...EVERY_REQUEST,
      ...PAGES,
      active: yesNo,
      created: loose,
      currency: text,
      lookup_keys: list(text, 10),
      product: text,
      recurring: loose,
      type: oneOf('one_time', 'recurring'),
    },
  },
  'POST /v1/prices': {
    fields: {
      ...EVERY_REQUEST,
      currency: needed(text),
      active: yesNo,
      billing_scheme: oneOf('per_unit', 'tiered'),
      currency_options: loose,
      custom_unit_amount: loose,
      lookup_key: text,
      metadata: map,
      nickname: text,
      product: text,
      product_data: loose,
      recurring: group({
        interval: needed(oneOf('day', 'month', 'week', 'year')),
        interval_count: whole(1),
        meter: text,
        usage_type: oneOf('licensed', 'metered'),
      }),
      tax_behavior: oneOf('exclusive', 'inclusive', 'unspecified'),
      tiers: loose,
      tiers_mode: oneOf('graduated', 'volume'),
      transfer_lookup_key: yesNo,
      transform_quantity: loose,
      unit_amount: whole(0),
      unit_amount_decimal: text,
    },
    also: (given) => {
      // "product: required unless product_data is provided"
      if (given.product === undefined && given.product_data === undefined) {
        return 'Missing required param: product.';
      }
      // "One of unit_amount, unit_amount_decimal, or custom_unit_amount is
      // required, unless billing_scheme=tiered."
      const amounts = ['unit_amount', 'unit_amount_decimal', 'custom_unit_amount'];
      if (given.billing_scheme !== 'tiered' && amounts.every((one) => given[one] === undefined)) {
        return 'Missing required param: unit_amount.';
      }
      return null;
    },
  },
  'GET /v1/billing_portal/configurations': {
    fields: { ...EVERY_REQUEST, ...PAGES, active: yesNo, is_default: yesNo },
  },
  'POST /v1/billing_portal/configurations': {
    fields: {
      ...EVERY_REQUEST,
      business_profile: loose,
      default_return_url: text,
      features: needed(portalFeatures(true)),
      login_page: loose,
      metadata: map,
      name: text,
    },
  },
  'POST /v1/billing_portal/configurations/{id}': {
    fields: {
      ...EVERY_REQUEST,
      active: yesNo,
      business_profile: loose,
      default_return_url: text,
      features: portalFeatures(false),
      login_page: loose,
      metadata: map,
      name: text,
    },
  },
  // Not in this version's list: payment_method_types, which Stripe now
  // refuses as a parameter it doesn't know (D815).
  'POST /v1/checkout/sessions': {
    fields: {
      ...EVERY_REQUEST,
      mode: needed(oneOf('payment', 'setup', 'subscription')),
      adaptive_pricing: loose,
      after_expiration: loose,
      allow_promotion_codes: yesNo,
      allowed_payment_method_types: list(oneOf(...PAYMENT_METHOD_TYPES)),
      automatic_tax: loose,
      billing_address_collection: oneOf('auto', 'required'),
      branding_settings: loose,
      cancel_url: text,
      client_reference_id: text,
      consent_collection: loose,
      currency: text,
      custom_fields: loose,
      custom_text: loose,
      customer: text,
      customer_account: text,
      customer_creation: oneOf('always', 'if_required'),
      customer_email: text,
      customer_update: loose,
      discounts: loose,
      excluded_payment_method_types: list(oneOf(...PAYMENT_METHOD_TYPES)),
      expires_at: whole(),
      integration_identifier: text,
      invoice_creation: loose,
      line_items: list(
        group({
          adjustable_quantity: loose,
          metadata: map,
          price: text,
          price_data: group({
            currency: needed(text),
            product: text,
            product_data: group({
              description: text,
              images: list(text),
              metadata: map,
              name: needed(text),
              tax_code: text,
              unit_label: text,
            }),
            recurring: loose,
            tax_behavior: text,
            unit_amount: whole(0),
            unit_amount_decimal: text,
          }),
          quantity: whole(0),
          tax_rates: list(text),
        }),
      ),
      locale: text,
      managed_payments: loose,
      marketing_attributions: loose,
      metadata: map,
      name_collection: loose,
      optional_items: loose,
      origin_context: loose,
      payment_intent_data: group({
        application_fee_amount: whole(0),
        capture_method: text,
        description: text,
        metadata: map,
        on_behalf_of: text,
        receipt_email: text,
        setup_future_usage: oneOf('off_session', 'on_session'),
        shipping: loose,
        statement_descriptor: text,
        statement_descriptor_suffix: text,
        transfer_data: loose,
        transfer_group: text,
      }),
      payment_method_collection: oneOf('always', 'if_required'),
      payment_method_configuration: text,
      payment_method_data: loose,
      payment_method_options: loose,
      permissions: loose,
      phone_number_collection: loose,
      redirect_on_completion: oneOf('always', 'if_required', 'never'),
      return_url: text,
      saved_payment_method_options: loose,
      setup_intent_data: loose,
      shipping_address_collection: loose,
      shipping_options: loose,
      submit_type: loose,
      subscription_data: group({
        application_fee_percent: text,
        billing_cycle_anchor: whole(),
        billing_cycle_anchor_config: loose,
        billing_mode: loose,
        default_tax_rates: list(text),
        description: text,
        invoice_settings: loose,
        metadata: map,
        on_behalf_of: text,
        pending_invoice_item_interval: loose,
        proration_behavior: oneOf('create_prorations', 'none'),
        transfer_data: loose,
        trial_end: whole(),
        trial_period_days: whole(1),
        trial_settings: loose,
      }),
      success_url: text,
      tax_id_collection: loose,
      ui_mode: loose,
      wallet_options: group({ link: group({ display: oneOf('auto', 'never') }) }),
    },
    also: (given, now) => {
      // "It can be anywhere from 30 minutes to 24 hours after Checkout Session creation."
      const at = typeof given.expires_at === 'string' ? Number(given.expires_at) : null;
      if (at !== null && (at < now + 30 * 60 - 60 || at > now + 24 * 3600 + 60)) {
        return 'Invalid expires_at: must be between 30 minutes and 24 hours from now.';
      }
      // payment_intent_data: "for Checkout Sessions in `payment` mode"; subscription_data
      // likewise "in `subscription` mode".
      if (given.payment_intent_data !== undefined && given.mode !== 'payment') {
        return 'You can only use payment_intent_data in payment mode.';
      }
      if (given.subscription_data !== undefined && given.mode !== 'subscription') {
        return 'You can only use subscription_data in subscription mode.';
      }
      // subscription_data.trial_end: "Has to be at least 48 hours in the future."
      const data = given.subscription_data;
      const trialEnd =
        typeof data === 'object' && typeof data.trial_end === 'string'
          ? Number(data.trial_end)
          : null;
      if (trialEnd !== null && trialEnd < now + 48 * 3600) {
        return 'Invalid subscription_data[trial_end]: must be at least 48 hours in the future.';
      }
      return null;
    },
  },
  'GET /v1/checkout/sessions/{id}': { fields: { ...EVERY_REQUEST } },
  'POST /v1/checkout/sessions/{id}/expire': { fields: { ...EVERY_REQUEST } },
  'GET /v1/subscriptions/{id}': { fields: { ...EVERY_REQUEST } },
  'POST /v1/subscriptions/{id}': {
    fields: {
      ...EVERY_REQUEST,
      add_invoice_items: loose,
      application_fee_percent: text,
      automatic_tax: loose,
      billing_cycle_anchor: oneOf('now', 'unchanged'),
      billing_schedules: loose,
      billing_thresholds: loose,
      cancel_at: text,
      cancel_at_period_end: yesNo,
      cancellation_details: loose,
      collection_method: oneOf('charge_automatically', 'send_invoice'),
      days_until_due: whole(0),
      default_payment_method: text,
      default_source: text,
      default_tax_rates: loose,
      description: text,
      discounts: loose,
      invoice_settings: loose,
      items: list(
        group({
          billing_thresholds: loose,
          clear_usage: yesNo,
          current_trial: loose,
          deleted: yesNo,
          discounts: loose,
          id: text,
          metadata: map,
          price: text,
          price_data: loose,
          quantity: whole(0),
          tax_rates: loose,
        }),
        20,
      ),
      metadata: map,
      off_session: yesNo,
      on_behalf_of: text,
      pause_collection: loose,
      payment_behavior: oneOf(
        'allow_incomplete',
        'default_incomplete',
        'error_if_incomplete',
        'pending_if_incomplete',
      ),
      payment_settings: loose,
      pending_invoice_item_interval: loose,
      proration_behavior: oneOf('always_invoice', 'create_prorations', 'none'),
      proration_date: whole(),
      transfer_data: loose,
      // "now" or a timestamp
      trial_end: text,
      trial_from_plan: yesNo,
      trial_settings: loose,
    },
    also: (given) => {
      if (
        given.trial_end !== undefined &&
        given.trial_end !== 'now' &&
        !/^\d+$/.test(String(given.trial_end))
      ) {
        return 'Invalid trial_end: must be "now" or a timestamp.';
      }
      // "Setting this flag to true together with trial_end is not allowed."
      if (given.trial_end !== undefined && given.trial_from_plan === 'true') {
        return 'You cannot set trial_from_plan together with trial_end.';
      }
      return null;
    },
  },
  'GET /v1/invoices': {
    fields: {
      ...EVERY_REQUEST,
      ...PAGES,
      collection_method: oneOf('charge_automatically', 'send_invoice'),
      created: loose,
      customer: text,
      customer_account: text,
      status: oneOf('draft', 'open', 'paid', 'uncollectible', 'void'),
      subscription: text,
    },
  },
  'POST /v1/invoices/{id}/void': { fields: { ...EVERY_REQUEST } },
  'GET /v1/charges': {
    fields: {
      ...EVERY_REQUEST,
      ...PAGES,
      created: loose,
      customer: text,
      payment_intent: text,
      transfer_group: text,
    },
  },
  'GET /v1/customers/{id}/payment_methods': {
    fields: {
      ...EVERY_REQUEST,
      ...PAGES,
      allow_redisplay: oneOf('always', 'limited', 'unspecified'),
      type: text,
    },
  },
  'GET /v1/payment_method_configurations': {
    fields: { ...EVERY_REQUEST, ...PAGES, application: text },
  },
  'POST /v1/payment_method_configurations': {
    fields: { ...EVERY_REQUEST, name: text, parent: text, ...paymentMethodPreferences() },
  },
  'POST /v1/payment_method_configurations/{id}': {
    fields: { ...EVERY_REQUEST, active: yesNo, name: text, ...paymentMethodPreferences() },
  },
  'GET /v1/webhook_endpoints': { fields: { ...EVERY_REQUEST, ...PAGES } },
  'POST /v1/webhook_endpoints/{id}': {
    fields: {
      ...EVERY_REQUEST,
      description: text,
      disabled: yesNo,
      enabled_events: list(text),
      metadata: map,
      url: text,
    },
  },
};

/** A form's fields as Stripe reads them: a[b][0]=c is { a: { b: { 0: 'c' } } }. */
export interface Tree {
  [name: string]: Tree | string;
}

export function treeOf(entries: Iterable<[string, string]>): Tree | string {
  const root: Tree = {};
  for (const [key, value] of entries) {
    const found = /^([^[\]]+)((?:\[[^[\]]*\])*)$/.exec(key);
    if (found === null) return `Invalid parameter name: ${key}`;
    const names = [
      found[1] as string,
      ...[...(found[2] ?? '').matchAll(/\[([^[\]]*)\]/g)].map((one) => one[1] as string),
    ];
    let at: Tree = root;
    for (const [n, raw] of names.entries()) {
      // a[]=x adds to a list, as a[0]=x, a[1]=y name its places.
      const name = raw === '' ? String(Object.keys(at).length) : raw;
      if (n === names.length - 1) {
        if (at[name] !== undefined) return `Invalid parameter: ${key} is given twice`;
        at[name] = value;
      } else {
        const next = at[name] ?? {};
        if (typeof next === 'string') return `Invalid parameter: ${key}`;
        at[name] = next;
        at = next;
      }
    }
  }
  return root;
}

const pathOf = (path: readonly string[]) =>
  path.map((one, n) => (n === 0 ? one : `[${one}]`)).join('');

function check(spec: Spec, given: Tree | string | undefined, path: string[]): string | null {
  const where = pathOf(path);
  if (given === undefined) return spec.required ? `Missing required param: ${where}.` : null;
  switch (spec.type) {
    case 'string':
      if (typeof given !== 'string') return `Invalid string: ${where}`;
      if (spec.values !== undefined && !spec.values.includes(given)) {
        return `Invalid ${where}: must be one of ${spec.values.join(', ')}`;
      }
      return null;
    case 'boolean':
      return given === 'true' || given === 'false' ? null : `Invalid boolean: ${where}`;
    case 'integer': {
      if (typeof given !== 'string' || !/^-?\d+$/.test(given)) return `Invalid integer: ${where}`;
      const value = Number(given);
      if (spec.least !== undefined && value < spec.least) {
        return `Invalid ${where}: must be at least ${spec.least}`;
      }
      if (spec.most !== undefined && value > spec.most) {
        return `Invalid ${where}: must be at most ${spec.most}`;
      }
      return null;
    }
    case 'map':
      return typeof given === 'string' && given !== '' ? `Invalid hash: ${where}` : null;
    case 'loose':
      return null;
    case 'array': {
      if (typeof given === 'string') return `Invalid array: ${where}`;
      const places = Object.keys(given);
      if (places.some((one, n) => one !== String(n))) return `Invalid array: ${where}`;
      if (spec.most !== undefined && places.length > spec.most) {
        return `Invalid ${where}: must have at most ${spec.most} items`;
      }
      for (const place of places) {
        const wrong = check(spec.of, given[place], [...path, place]);
        if (wrong !== null) return wrong;
      }
      return null;
    }
    case 'object':
      if (typeof given === 'string') return `Invalid object: ${where}`;
      return checkFields(spec.fields, given, path);
  }
}

function checkFields(fields: Fields, given: Tree, path: string[]): string | null {
  for (const name of Object.keys(given)) {
    if (fields[name] === undefined) return `Received unknown parameter: ${pathOf([...path, name])}`;
  }
  for (const [name, spec] of Object.entries(fields)) {
    const wrong = check(spec, given[name], [...path, name]);
    if (wrong !== null) return wrong;
  }
  return null;
}

/**
 * What Stripe would say to this request, in Stripe's words, or null when the
 * reference allows it. A request the reference doesn't list is refused.
 */
export function refusal(
  method: string,
  path: string,
  entries: Iterable<[string, string]>,
  now: number = Math.floor(Date.now() / 1000),
): string | null {
  const route = path
    .replace(/^(\/v1\/billing_portal\/configurations)\/[^/]+$/, '$1/{id}')
    .replace(/^(\/v1\/payment_method_configurations)\/[^/]+$/, '$1/{id}')
    .replace(/^(\/v1\/webhook_endpoints)\/[^/]+$/, '$1/{id}')
    .replace(/^(\/v1\/subscriptions)\/[^/]+$/, '$1/{id}')
    .replace(/^(\/v1\/invoices)\/[^/]+(\/void)$/, '$1/{id}$2')
    .replace(/^(\/v1\/customers)\/[^/]+(\/payment_methods)$/, '$1/{id}$2')
    .replace(/^(\/v1\/checkout\/sessions)\/[^/]+(\/expire)?$/, '$1/{id}$2');
  const endpoint = REFERENCE[`${method} ${route}`];
  if (endpoint === undefined) return `Unrecognized request URL (${method}: ${path}).`;
  const given = treeOf(entries);
  if (typeof given === 'string') return given;
  return checkFields(endpoint.fields, given, []) ?? endpoint.also?.(given, now) ?? null;
}
