const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript');
const cache=new Map();
function load(file){
  if(cache.has(file))return cache.get(file).exports;
  const mod=new Module(file,module);
  mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
  const original=mod.require.bind(mod);
  mod.require=id=>id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):original(id);
  // Match CommonJS: expose partial exports before evaluating circular imports.
  cache.set(file,mod);
  try{
    const {outputText}=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}});
    mod._compile(outputText,file);return mod.exports;
  }catch(error){cache.delete(file);throw error;}
}
module.exports=name=>load(path.resolve(__dirname,'../..',name+'.ts'));
