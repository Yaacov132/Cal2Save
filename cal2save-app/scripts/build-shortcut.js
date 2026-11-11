const fs = require('fs');
const path = require('path');

const COND_GROUP_UUID = 'C2S00000-COND-0001-0000-000000000001';
const UUID_ACTION_UUID = '97D672D1-1C2F-40A5-A452-868D8C7C0A47';
const DATE_ACTION_UUID = 'F6B13DE7-B2A8-4D62-A6F0-4CE3C356B994';
const URL_ACTION_UUID = 'C2S00001-URL1-0002-0000-000000000002';
const OPEN_URL_ACTION_UUID = 'C2S00002-OPEN-0003-0000-000000000003';
const ALERT_ACTION_UUID = 'C2S00003-ALRT-0004-0000-000000000004';

function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Build URL string with tokens:
// https://cal2save.web.app/?action=log_expense&amount=[Amount]&merchant=[Merchant]&card=[Card or Pass]&date=[Date]&event_id=[UUID]
const p0 = 'https://cal2save.web.app/?action=log_expense&amount=';
const p1 = '&merchant=';
const p2 = '&card=';
const p3 = '&date=';
const p4 = '&event_id=';

let urlStr = '';
const urlRanges = {};

urlStr += p0;
urlRanges[`{${urlStr.length}, 1}`] = {
  Aggrandizements: [{ PropertyName: 'Amount', Type: 'WFPropertyVariableAggrandizement' }],
  Type: 'ExtensionInput'
};
urlStr += '\uFFFC';

urlStr += p1;
urlRanges[`{${urlStr.length}, 1}`] = {
  Aggrandizements: [{ PropertyName: 'Merchant', Type: 'WFPropertyVariableAggrandizement' }],
  Type: 'ExtensionInput'
};
urlStr += '\uFFFC';

urlStr += p2;
urlRanges[`{${urlStr.length}, 1}`] = {
  Aggrandizements: [{ PropertyName: 'Card or Pass', Type: 'WFPropertyVariableAggrandizement' }],
  Type: 'ExtensionInput'
};
urlStr += '\uFFFC';

urlStr += p3;
urlRanges[`{${urlStr.length}, 1}`] = {
  Aggrandizements: [{ Type: 'WFDateFormatVariableAggrandizement', WFDateFormat: "yyyy-MM-dd'T'HH:mm:ssZ", WFDateFormatStyle: 'Custom', WFISO8601IncludeTime: true }],
  OutputName: 'תאריך',
  OutputUUID: DATE_ACTION_UUID,
  Type: 'ActionOutput'
};
urlStr += '\uFFFC';

urlStr += p4;
urlRanges[`{${urlStr.length}, 1}`] = {
  OutputName: 'UUID',
  OutputUUID: UUID_ACTION_UUID,
  Type: 'ActionOutput'
};
urlStr += '\uFFFC';

function renderAttachmentDict(ranges) {
  let xml = '<dict>\n';
  for (const [rangeKey, item] of Object.entries(ranges)) {
    xml += `\t\t\t\t\t\t\t<key>${rangeKey}</key>\n`;
    xml += '\t\t\t\t\t\t\t<dict>\n';
    if (item.Aggrandizements) {
      xml += '\t\t\t\t\t\t\t\t<key>Aggrandizements</key>\n\t\t\t\t\t\t\t\t<array>\n';
      for (const agg of item.Aggrandizements) {
        xml += '\t\t\t\t\t\t\t\t\t<dict>\n';
        for (const [k, v] of Object.entries(agg)) {
          if (typeof v === 'boolean') {
            xml += `\t\t\t\t\t\t\t\t\t\t<key>${k}</key>\n\t\t\t\t\t\t\t\t\t\t<${v}/>\n`;
          } else {
            xml += `\t\t\t\t\t\t\t\t\t\t<key>${k}</key>\n\t\t\t\t\t\t\t\t\t\t<string>${escapeXml(v)}</string>\n`;
          }
        }
        xml += '\t\t\t\t\t\t\t\t\t</dict>\n';
      }
      xml += '\t\t\t\t\t\t\t\t</array>\n';
    }
    if (item.OutputName) {
      xml += `\t\t\t\t\t\t\t\t<key>OutputName</key>\n\t\t\t\t\t\t\t\t<string>${escapeXml(item.OutputName)}</string>\n`;
    }
    if (item.OutputUUID) {
      xml += `\t\t\t\t\t\t\t\t<key>OutputUUID</key>\n\t\t\t\t\t\t\t\t<string>${escapeXml(item.OutputUUID)}</string>\n`;
    }
    xml += `\t\t\t\t\t\t\t\t<key>Type</key>\n\t\t\t\t\t\t\t\t<string>${escapeXml(item.Type)}</string>\n`;
    xml += '\t\t\t\t\t\t\t</dict>\n';
  }
  xml += '\t\t\t\t\t\t</dict>';
  return xml;
}

const shortcutXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>WFQuickActionSurfaces</key>
	<array/>
	<key>WFWorkflowActions</key>
	<array>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.conditional</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>GroupingIdentifier</key>
				<string>${COND_GROUP_UUID}</string>
				<key>WFCondition</key>
				<integer>100</integer>
				<key>WFControlFlowMode</key>
				<integer>0</integer>
				<key>WFInput</key>
				<dict>
					<key>Type</key>
					<string>Variable</string>
					<key>Variable</key>
					<dict>
						<key>Value</key>
						<dict>
							<key>Aggrandizements</key>
							<array>
								<dict>
									<key>PropertyName</key>
									<string>Amount</string>
									<key>Type</key>
									<string>WFPropertyVariableAggrandizement</string>
								</dict>
							</array>
							<key>Type</key>
							<string>ExtensionInput</string>
						</dict>
						<key>WFSerializationType</key>
						<string>WFTextTokenAttachment</string>
					</dict>
				</dict>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.detect.uuid</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>UUID</key>
				<string>${UUID_ACTION_UUID}</string>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.date</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>UUID</key>
				<string>${DATE_ACTION_UUID}</string>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.url</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>UUID</key>
				<string>${URL_ACTION_UUID}</string>
				<key>WFURLActionURL</key>
				<dict>
					<key>Value</key>
					<dict>
						<key>attachmentsByRange</key>
						${renderAttachmentDict(urlRanges)}
						<key>string</key>
						<string>${escapeXml(urlStr)}</string>
					</dict>
					<key>WFSerializationType</key>
					<string>WFTextTokenString</string>
				</dict>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.openurl</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>UUID</key>
				<string>${OPEN_URL_ACTION_UUID}</string>
				<key>WFInput</key>
				<dict>
					<key>Value</key>
					<dict>
						<key>OutputName</key>
						<string>כתובת URL</string>
						<key>OutputUUID</key>
						<string>${URL_ACTION_UUID}</string>
						<key>Type</key>
						<string>ActionOutput</string>
					</dict>
					<key>WFSerializationType</key>
					<string>WFTextTokenAttachment</string>
				</dict>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.conditional</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>GroupingIdentifier</key>
				<string>${COND_GROUP_UUID}</string>
				<key>WFControlFlowMode</key>
				<integer>1</integer>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.alert</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>UUID</key>
				<string>${ALERT_ACTION_UUID}</string>
				<key>WFAlertActionCancelButtonShown</key>
				<false/>
				<key>WFAlertActionMessage</key>
				<string>לא זוהתה עסקת Apple Pay תקינה. אנא ודא שבאוטומציית הארנק באייפון מוגדר להעביר את ״קלט קיצור דרך״.</string>
				<key>WFAlertActionTitle</key>
				<string>Cal2Save</string>
			</dict>
		</dict>
		<dict>
			<key>WFWorkflowActionIdentifier</key>
			<string>is.workflow.actions.conditional</string>
			<key>WFWorkflowActionParameters</key>
			<dict>
				<key>GroupingIdentifier</key>
				<string>${COND_GROUP_UUID}</string>
				<key>WFControlFlowMode</key>
				<integer>2</integer>
			</dict>
		</dict>
	</array>
	<key>WFWorkflowClientVersion</key>
	<string>4711</string>
	<key>WFWorkflowHasOutputFallback</key>
	<false/>
	<key>WFWorkflowHasShortcutInputVariables</key>
	<true/>
	<key>WFWorkflowIcon</key>
	<dict>
		<key>WFWorkflowIconGlyphNumber</key>
		<integer>61440</integer>
		<key>WFWorkflowIconStartColor</key>
		<integer>1440408063</integer>
	</dict>
	<key>WFWorkflowImportQuestions</key>
	<array/>
	<key>WFWorkflowInputContentItemClasses</key>
	<array>
		<string>WFTransactionContentItem</string>
		<string>WFAppContentItem</string>
		<string>WFDateContentItem</string>
		<string>WFNumberContentItem</string>
		<string>WFStringContentItem</string>
	</array>
	<key>WFWorkflowMinimumClientVersion</key>
	<integer>900</integer>
	<key>WFWorkflowMinimumClientVersionString</key>
	<string>900</string>
	<key>WFWorkflowTypes</key>
	<array>
		<string>Watch</string>
		<string>WFWorkflowTypeShowInSearch</string>
	</array>
</dict>
</plist>
`;

const outputPath = path.join(__dirname, '../public/Cal2Save.shortcut');
fs.writeFileSync(outputPath, shortcutXml, 'utf8');
console.log('Successfully generated interactive Safari Cal2Save.shortcut at', outputPath);
