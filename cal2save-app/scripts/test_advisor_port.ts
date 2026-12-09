/** Advisor port (GCP migration V2 step 4): backend-neutral document items for advisor_links, months and tasks. */
import { docItems, linkDocPath } from '../src/data/advisorPort';

let failures = 0;
function check(c: boolean, m: string) { if (c) console.log(`✅ PASSED: ${m}`); else { failures++; console.error(`❌ FAILED: ${m}`); } }
const d = (id: string, data: unknown) => ({ id, data: () => data });

{
  const items = docItems({ docs: [d('a_1', { active: true }), d('b_2', { sig: 'x' })] });
  check(items.length === 2 && items[0].id === 'a_1' && items[1].id === 'b_2' && items[1].data.sig === 'x', 'ADV-001 documents become {id, data} items in the original order');
  check(docItems({ docs: [] }).length === 0, 'ADV-002 an empty snapshot yields an empty list (callers use length === 0 where they used snap.empty)');
}
check(linkDocPath('adv1_cli1') === 'advisor_links/adv1_cli1', 'ADV-003 the link document path is unchanged');
console.log(failures === 0 ? '\nALL ADVISOR PORT TESTS PASSED' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
