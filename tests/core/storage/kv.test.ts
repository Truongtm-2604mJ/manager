import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { indexedDbKv, memoryKv, type KeyValue } from '../../../src/core/storage/kv';

function suite(name: string, make: () => Promise<KeyValue>) {
  describe(name, () => {
    it('set/get/del', async () => {
      const kv = await make();
      expect(await kv.get('a')).toBeUndefined();
      await kv.set('a', { n: 1 });
      expect(await kv.get('a')).toEqual({ n: 1 });
      await kv.del('a');
      expect(await kv.get('a')).toBeUndefined();
    });
    it('giá trị trả ra và lưu vào là bản sao', async () => {
      const kv = await make();
      const v = { n: [1] };
      await kv.set('a', v);
      v.n.push(2);
      const got = (await kv.get<{ n: number[] }>('a'))!;
      expect(got.n).toEqual([1]);
      got.n.push(9);
      expect(await kv.get('a')).toEqual({ n: [1] });
    });
  });
}

suite('memoryKv', async () => memoryKv());
describe('indexedDbKv', () => {
  let factory: IDBFactory;
  beforeEach(() => {
    factory = new IDBFactory();
  });
  suite('kv suite', () => indexedDbKv('kv-db', factory));

  it('mở lại vẫn thấy giá trị', async () => {
    const a = await indexedDbKv('kv-db', factory);
    await a.set('k', { x: 1 });
    const b = await indexedDbKv('kv-db', factory);
    expect(await b.get('k')).toEqual({ x: 1 });
  });
});
