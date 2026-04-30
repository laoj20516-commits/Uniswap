/** 与历史 ethereum-waffle `Fixture` 一致，供 `loadFixture` 使用。 */
export type Fixture<T> = () => Promise<T>
