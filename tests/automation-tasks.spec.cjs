const { test, expect } = require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(process.cwd(),'index.html'),'utf8');
test('automation tasks UI is tenant-scoped and uses owner completion RPC',async()=>{
 for(const id of ['automationTasksCard','automationTaskCount','refreshAutomationTasks','automationTaskList']) expect(source).toContain('id="'+id+'"');
 expect(source).toContain('async function loadAutomationTasks()');
 expect(source).toContain(".from('automation_follow_up_tasks')");
 expect(source).toContain(".eq('company_id',currentCompany.id)");
 expect(source).toContain(".in('status',['pending','completed','cancelled'])");
 expect(source).toContain("'complete_automation_follow_up_task'");
});
test('company pause controls use owner-only RPCs and preserve the global emergency pause', async () => {
  expect(source).toContain('id="automationControlsCard"');
  expect(source).toContain("'get_automation_control_status'");
  expect(source).toContain("'set_automation_company_pause'");
  expect(source).toContain("globalPaused&&companyPaused");
});
test('automation rules UI uses the validated owner RPC and allowlisted internal task action',async()=>{
 for(const id of ['automationRulesCard','automationRuleForm','automationRuleName','automationRuleTrigger','automationRuleStatusFilter','automationRulePriorityFilter','automationRuleTaskTitle','automationRuleStatus','automationRuleList']) expect(source).toContain('id="'+id+'"');
 expect(source).toContain("'save_automation_rule'");
 expect(source).toContain("p_action_config:{title:$('automationRuleTaskTitle').value.trim(),description:$('automationRuleTaskDescription').value.trim()}");
 expect(source).toContain("await loadAutomationRules()");
 expect(source).toContain("event dispatch is not connected yet");
});
test('automation rule editor labels exist in all five locales',async()=>{
 const start=source.indexOf('const interfaceTranslations ='),end=source.indexOf('function tr(',start),sandbox={};
 vm.runInNewContext(source.slice(start,end)+'\nglobalThis.__dicts={interfaceTranslations,extendedInterfaceTranslations,finalViewTranslations};',sandbox);
 for(const language of ['en','es','fr','it','de']){
  const merged=Object.assign({},sandbox.__dicts.interfaceTranslations[language],sandbox.__dicts.extendedInterfaceTranslations[language],sandbox.__dicts.finalViewTranslations[language]);
  for(const key of ['automationRulesTitle','automationRulesHelp','automationRulesDispatcherNotice','automationRuleName','automationRuleDescription','automationRuleTrigger','automationTriggerCreated','automationTriggerUpdated','automationRuleStatusFilter','automationAnyStatus','automationRulePriorityFilter','automationAnyPriority','automationRuleTaskTitle','automationRuleTaskDescription','automationRuleStatus','automationRuleDraft','automationRuleActive','automationRulePaused','automationRuleSave','automationRuleNew','automationRulesRefresh','automationRulesLoading','automationRulesLoadFailed','automationRulesEmpty','automationRuleEdit','automationRuleActivate','automationRulePauseAction','automationRuleArchive','automationRuleSaveFailed','automationRuleSaved','automationRuleArchived']) expect(merged[key],key+' missing in '+language).toBeTruthy();
 }
});
test('automated task interface labels exist in all five locales',async()=>{
 const start=source.indexOf('const interfaceTranslations ='),end=source.indexOf('function tr(',start),sandbox={};
 vm.runInNewContext(source.slice(start,end)+'\nglobalThis.__dicts={interfaceTranslations,extendedInterfaceTranslations,finalViewTranslations};',sandbox);
 for(const language of ['en','es','fr','it','de']){
  const merged=Object.assign({},sandbox.__dicts.interfaceTranslations[language],sandbox.__dicts.extendedInterfaceTranslations[language],sandbox.__dicts.finalViewTranslations[language]);
  for(const key of ['automationTaskHistoryTitle','automationTasksHelp','automationTasksPending','refreshAutomationTasks','loadingAutomationTasks','automationTasksLoadFailed','noAutomationTasks','automationTaskDue','automationTaskNoDueDate','completeAutomationTask','automationTaskCompleteFailed','automationGlobalPauseButton','automationTaskStatusPrefix']) expect(merged[key],key+' missing in '+language).toBeTruthy();
 }
});
