const path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');

// Legacy engine unit harnesses replace persistence and do not open an Obsidian
// installation. Supply a stable, isolated location at that existing mock
// boundary; the real rotation guard still runs and observes absence via lstat.
// No directory is created and no production ownership/admission API is changed.
module.exports=function unitExecutionLocation(plugin){
  const vault=path.resolve(plugin.app?.vault?.adapter?.basePath || os.tmpdir());
  const installationDirectory=path.join(os.tmpdir(),'autooc-unit-installation-'+randomUUID());
  const location={vault,installationDirectory,configurationFile:path.join(installationDirectory,'data.json'),
    runtimeDirectory:path.join(installationDirectory,'runtime')};
  const selected=plugin.selectedExecutionLocation;
  plugin.selectedExecutionLocation=function(...args){
    // Some harnesses later replace their unit app with a real installation.
    // Keep those integration paths on the production resolver.
    if(this.app?.vault?.configDir && this.manifest?.id)return selected.apply(this,args);
    return location;
  };
  return location;
};
