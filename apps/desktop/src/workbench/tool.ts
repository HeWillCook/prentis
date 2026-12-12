export interface Tool<Config, State, Action> {
  parse(input: unknown): Config
  initial(config: Config): State
  reduce(state: State, action: Action): State
  describe(state: State): string
  project(state: State): unknown
  restore(snapshot: unknown): State
}
