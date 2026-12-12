import { expect, it } from 'vitest'
import { roomTopic } from './relay'

it('encodes both MQTT wildcards and topic separators in the room hash', async () => {
  expect(await roomTopic('AAAAAAAAAAAAAAAB')).toBe('monopoly8p/v1/Qk6mimgt10-rzm6akqBSGcI_bQb-op7frox8QPFekFQ=')
})
