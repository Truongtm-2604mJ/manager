import { memoryAdapter } from '../../../src/core/storage/memory';
import { runAdapterContract } from './adapter.contract';

runAdapterContract('memoryAdapter', async (stores, initial) => memoryAdapter(stores, initial));
