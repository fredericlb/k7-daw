// moduleParams.ts — what each `offline` module is set to, by module name. A value set to what it
// already is answers the same object, so nothing that holds it re-renders.

export type ModuleParams = Record<string, Record<string, number>>;

export function withModuleParam(
  params: ModuleParams,
  module: string,
  name: string,
  value: number,
): ModuleParams {
  if (Object.is(params[module]?.[name], value)) return params;
  return { ...params, [module]: { ...params[module], [name]: value } };
}
