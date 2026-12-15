import type { AIProvider } from '../domain/aiContracts.ts';
import { MockAIProvider } from '../domain/mockAIProvider.ts';
import { prepareArcDemo, type DemoScenario } from '../domain/arcDemo.ts';
import { offlineArcTransport } from './offlineArcTransport.ts';

// The only provider composition point. No SDK, credentials or network.
export const reviewProvider: AIProvider = new MockAIProvider();

export function createArcDemo(scenario: DemoScenario = 'effort') {
  return prepareArcDemo(offlineArcTransport(reviewProvider), Date.now, scenario);
}
