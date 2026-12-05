// Stripe's API reference, for the version PrePenny pins (2026-11-18.endive),
// as far as scripts/stripe-prices.ts uses it: what each request may send,
// what it must send, and the values Stripe takes. The tests' stand-in for
// Stripe refuses what Stripe would, with Stripe's own words, so a field
// Stripe refuses fails here first, not in the Database workflow on main (D781).
//
// Read on 5 Dec 2026 from docs.stripe.com/api (the reference showed
// 2026-11-18.endive): products/create and list, prices/create and list,
// customer_portal/configurations/create, update and list. An object whose
// insides PrePenny never sends is "loose": taken, but not looked into.
//
// Only the tests use this file. It sends nothing anywhere.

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

interface Endpoint {
  readonly fields: Fields;
  /** Rules the reference states in words rather than as "required". */
  readonly also?: (given: Tree) => string | null;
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
): string | null {
  const route = path.replace(/^(\/v1\/billing_portal\/configurations)\/[^/]+$/, '$1/{id}');
  const endpoint = REFERENCE[`${method} ${route}`];
  if (endpoint === undefined) return `Unrecognized request URL (${method}: ${path}).`;
  const given = treeOf(entries);
  if (typeof given === 'string') return given;
  return checkFields(endpoint.fields, given, []) ?? endpoint.also?.(given) ?? null;
}
