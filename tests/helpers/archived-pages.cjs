// Synthetic catalog metadata only: these historical locations are never test destinations.
module.exports=function archivedPage(proof=false,id='archived-windows') {
  const page={id,name:'Archived Windows Page',objective:'Retain historical evidence',
    directory:'C:\\synthetic\\project\\.autooc\\worktrees\\'+id,
    kind:proof?'worktree':'folder',archived:true,workflowIds:['portable'],taskIds:['portable-task'],
    requirementId:'REQ-SYNTHETIC',requirementFile:{path:'.autooc/requirement.md',sha256:'a'.repeat(64)}};
  if(proof) {
    page.repository='C:\\synthetic\\project';page.branch='feat/synthetic';
    page.worktreeRemoval={status:'removed',token:'11111111-1111-4111-8111-111111111111',
      ownerToken:'22222222-2222-4222-8222-222222222222',requestedAt:'2026-11-27T00:00:00.000Z',
      completedAt:'2026-11-27T00:01:00.000Z',proof:{directory:page.directory,repository:page.repository,
        commonDirectory:'C:\\synthetic\\project\\.git',gitDirectory:'C:\\synthetic\\project\\.git\\worktrees\\'+id,
        branch:page.branch,head:'b'.repeat(40),directoryIdentity:'1:2:3',gitIdentity:'1:4:5'}};
  }
  return page;
};
