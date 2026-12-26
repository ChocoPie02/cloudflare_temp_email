/**
 * Building blocks shared by the OpenAPI path files.
 */

export type Schema = Record<string, unknown>;
export type Operation = Record<string, unknown>;

export const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });

export const json = (schema: Schema, example?: unknown): Schema => ({
    'application/json': example === undefined ? { schema } : { schema, example },
});

export const ok = (schema: Schema = ref('Success'), example?: unknown): Schema => ({
    200: { description: 'OK', content: json(schema, example) },
});

export const errors: Schema = {
    400: { $ref: '#/components/responses/BadRequest' },
    401: { $ref: '#/components/responses/Unauthorized' },
    403: { $ref: '#/components/responses/Forbidden' },
};

export const body = (schema: Schema, example?: unknown, required = true): Schema => ({
    required, content: json(schema, example),
});

export const pathParam = (name: string, description: string, type: 'integer' | 'string' = 'integer'): Schema => ({
    name, in: 'path', required: true, description, schema: { type },
});

export const queryParam = (name: string, description: string, schema: Schema = { type: 'string' }, required = false): Schema => ({
    name, in: 'query', required, description, schema,
});

export const paging = [
    queryParam('limit', 'Page size (1-100).', { type: 'integer', default: 20, minimum: 1, maximum: 100 }, true),
    queryParam('offset', 'Rows to skip.', { type: 'integer', default: 0, minimum: 0 }, true),
];

export const list = (item: string): Schema => ({
    type: 'object',
    properties: {
        results: { type: 'array', items: ref(item) },
        count: { type: 'integer', description: 'Total rows (only on the first page).' },
    },
});

/**
 * security: [] = no credential; ['A', 'B'] = send A and B together;
 * [['A'], ['B']] = either A or B ([] inside means "optional").
 */
export const op = (
    tag: string, summary: string, extra: Operation = {}, security: string[] | string[][] = [['AdminAuth'], ['UserAccessToken']],
): Operation => {
    const alternatives = (security.length && Array.isArray(security[0]) ? security : security.length ? [security] : []) as string[][];
    return {
        tags: [tag],
        summary,
        security: alternatives.map(names => Object.fromEntries(names.map(s => [s, []]))),
        responses: { ...ok(), ...errors },
        ...extra,
        ...(extra.responses ? { responses: { ...(extra.responses as Schema), ...errors } } : {}),
    };
};

export const webhookExample = {
    enabled: true,
    url: 'https://example.com/hooks/mail',
    method: 'POST',
    headers: '{\n  "Content-Type": "application/json"\n}',
    body: '{\n  "from": "${from}",\n  "to": "${to}",\n  "subject": "${subject}",\n  "text": "${parsedText}"\n}',
};
