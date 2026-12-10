// Run after the server build. Request schemas come from the same Zod validators as Express.
import { readFile, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import * as v from '../dist/src/modules/aac/validation.js'

const schema = name => ({ $ref: '#/components/schemas/'+name })
const list = items => ({ type:'array', items })
const nullable = value => ({ anyOf:[value,{type:'null'}] })
const object = fields => ({ type:'object', properties:fields, required:Object.keys(fields), additionalProperties:false })
const page = item => object({ items:list(schema(item)), nextOffset:nullable({type:'integer'}) })
const string = {type:'string'}, integer = {type:'integer'}, id = {type:'string',format:'uuid'}
const locale = {enum:['ar','he','en']}, direction = {enum:['RTL','LTR']}, kind = {enum:['CORE','FRINGE']}
const scope = {enum:['public','personal']}
const localized = { requestedLocale:locale,resolvedLocale:nullable(locale),label:nullable(string),spokenText:nullable(string) }
const board = { id,title:string,rows:integer,columns:integer,locale,direction,revision:integer }
const entry = { id,scope,kind,...localized,pictogram:nullable(schema('Pictogram')) }
const favorite = { id,position:integer,entryId:nullable(id),phraseId:nullable(id),pictogramId:nullable(id) }
function input(validator) {
  const result = z.toJSONSchema(validator,{io:'input'})
  delete result.$schema
  return result
}
const inputs = { NewBoard:v.boardInput, EditBoard:v.revisionInput.extend({changes:v.boardEdit}), Revision:v.revisionInput,
  Copy:v.copyInput, CopyStarter:v.copyInput.extend({locale:v.locale.default('en')}), Operation:v.operation,
  NewCategory:v.categoryInput, Word:v.vocabularyInput, Membership:v.membership, NewPhrase:v.phraseInput,
  EditPhrase:v.phraseEdit, NewFavorite:v.favoriteInput, FavoriteOrder:v.favoriteOrder }
const schemas = {
  ...Object.fromEntries(Object.entries(inputs).map(([name,validator])=>[name,input(validator)])),
  Identity:object({id}), Board:object(board), Boards:page('Board'),
  Pictogram:object({id,source:string,externalId:nullable(string),assetKey:string,sha256:string,creator:string,
    rightsHolder:string,license:string,sourceUrl:nullable(string),modificationNote:nullable(string),...localized}),
  Entry:object(entry), Vocabulary:page('Entry'),
  Details:object({...entry,categoryIds:list(id),translations:list(object({locale,label:string,spokenText:nullable(string)}))}),
  Category:object({id,parentId:nullable(id),scope,...localized}), Categories:page('Category'),
  BoardView:object({...board,contentDigest:string,tiles:list(object({id,row:integer,column:integer,entryId:id,entry:nullable(schema('Entry'))}))}),
  Starter:object({id:{const:'basics'},title:string,rows:integer,columns:integer,locale,direction,
    tiles:list(object({row:integer,column:integer,entry:schema('Entry')}))}),
  Starters:object({items:list(schema('Starter'))}),
  Phrase:object({id,text:string,locale,revision:integer}), Phrases:page('Phrase'),
  Favorite:object(favorite), FavoriteDetails:object({...favorite,entry:nullable(schema('Entry'))}), Favorites:page('FavoriteDetails'),
  Error:object({error:{ type:'object',required:['code','requestId'],properties:{code:string,requestId:id,currentRevision:integer} }}),
}
schemas.AssetDescriptor = object({...schemas.Pictogram.properties,imageUrl:nullable(string),licenseUrl:nullable(string),attribution:string})
schemas.EditBoard.properties.changes.minProperties = 1
schemas.Operation.description = 'Use one stable operation ID and timestamp per edit. A metadata change requires at least one field.'
schemas.Word.description = 'Include one translation per supplied locale and distinct personal category IDs.'
const info = { title:'AAC core services',version:'1.1.0',
  description:'Physical coordinates are zero-based from the top left. Locale fallback tries the requested language, English, Arabic and Hebrew. Private writes use the Phase 4 cookie, Origin and X-AAC-Request. Read the AAC service contract for replay and publication rules.' }
const params = {
  origin:{in:'header',name:'Origin',required:true,schema:string,description:'Configured frontend origin'},
  guard:{in:'header',name:'X-AAC-Request',required:true,schema:{const:'1'}},
}
const paths = {}
const errorCodes = {400:'Invalid input or operation time',401:'Valid session required',403:'Browser origin denied',
  404:'Resource unavailable',409:'Transaction, occupied position, revision or operation conflict',413:'Request body too large'}
const json = value => ({'application/json':{schema:value}})
function route(method, path, operationId, summary, result, {body,query,status=200}={}) {
  const secured = path.startsWith('/subjects')
  const parameters = Array.from(path.matchAll(/\{(\w+)\}/g), match => ({in:'path',name:match[1],required:true,schema:id}))
  if (query) for (const [name,field] of Object.entries(input(query).properties)) parameters.push({in:'query',name,schema:field})
  if (method !== 'get') parameters.push(...['origin','guard'].map(name=>({$ref:'#/components/parameters/'+name})))
  const success = {description:summary,...(result && {content:json(schema(result))})}
  const responses = {[status]:success,default:{$ref:'#/components/responses/Error'}}
  for (const code of Object.keys(errorCodes)) {
    if (code === '401' && !secured || ['409','413'].includes(code) && method === 'get') continue
    responses[code] = {$ref:'#/components/responses/Http'+code}
  }
  const operation = {operationId,summary,security:secured?[{Access:[]}]:[],parameters,responses}
  if (body) operation.requestBody = {required:true,content:json(schema(body))}
  paths[path] ??= {}
  paths[path][method] = operation
}
const pub = '/public'
const s = '/subjects/{subject}'
for (const [prefix,tag] of [[pub,'Public'],[s,'Subject']]) {
  route('get',prefix+'/categories','list'+tag+'Categories','Browse translated categories and optionally limit to immediate children.','Categories',{query:v.categoryQuery})
  route('get',prefix+'/vocabulary','search'+tag+'Vocabulary','Browse vocabulary or search translated labels, with category and kind filters.','Vocabulary',{query:v.vocabularyQuery})
  route('get',prefix+'/vocabulary/{id}','get'+tag+'Word','Read a word with all translations and visible category memberships.','Details',{query:v.language})
}
route('get',pub+'/pictograms/{id}','getPublishedPictogram','Read public pictogram metadata, attribution and selected translation.','Pictogram',{query:v.language})
route('get',pub+'/pictograms/{id}/asset','getAssetDescriptor','Read credit, license, integrity and the local image reference. Legacy images may have a null reference.','AssetDescriptor',{query:v.language})
const imagePath = pub+'/pictograms/{id}/image'
route('get',imagePath,'getPictogramImage','Read approved PNG bytes. A withdrawn or unavailable image returns 404.',null)
paths[imagePath].get.responses[200].content = {'image/png':{schema:{type:'string',format:'binary'}}}
route('get',pub+'/starter-boards','listStarterBoards','List available curated layouts.','Starters',{query:v.language})
route('get',pub+'/starter-boards/basics','getBasics','Read the published Basics grid.','Starter',{query:v.language})
route('post',s+'/starter-boards/basics/copy','copyStarter','Create a personal board from Basics.','Board',{body:'CopyStarter',status:201})
route('get',s+'/boards','listBoards','List board metadata for the authorized subject.','Boards',{query:v.page})
route('post',s+'/boards','createBoard','Create an empty personal board.','Board',{body:'NewBoard',status:201})
route('get',s+'/boards/{id}','readBoard','Read the localized grid in one consistent snapshot.','BoardView',{query:v.language})
route('patch',s+'/boards/{id}','editBoard','Change board metadata at the expected revision.','Board',{body:'EditBoard'})
route('delete',s+'/boards/{id}','deleteBoard','Delete a board at the expected revision.',null,{body:'Revision',status:204})
route('post',s+'/boards/{id}/duplicate','duplicateBoard','Copy a board and allocate fresh tile identifiers.','Board',{body:'Copy',status:201})
route('post',s+'/boards/{id}/operations','applyOperation','Apply or replay a tile or metadata edit transactionally.','Revision',{body:'Operation'})
route('post',s+'/categories','createCategory','Create a personal category with a fixed optional parent.','Identity',{body:'NewCategory',status:201})
route('post',s+'/categories/{id}/entries','attachEntry','Add a visible word to a personal category.',null,{body:'Membership',status:204})
route('delete',s+'/categories/{id}/entries/{entry}','detachEntry','Remove membership from a personal category.',null,{status:204})
route('post',s+'/vocabulary','createWord','Create personal core or fringe vocabulary.','Identity',{body:'Word',status:201})
route('patch',s+'/vocabulary/{id}','editWord','Replace the editable word fields, translations and memberships together.','Identity',{body:'Word'})
route('get',s+'/phrases','listPhrases','List explicitly saved phrases for the signed-in owner.','Phrases',{query:v.page})
route('get',s+'/phrases/{id}','readPhrase','Read a saved phrase.','Phrase')
route('post',s+'/phrases','savePhrase','Explicitly save a phrase.','Phrase',{body:'NewPhrase',status:201})
route('patch',s+'/phrases/{id}','editPhrase','Update a saved phrase at the expected revision.','Phrase',{body:'EditPhrase'})
route('delete',s+'/phrases/{id}','deletePhrase','Delete a saved phrase at the expected revision.',null,{body:'Revision',status:204})
route('get',s+'/favorites','listFavorites','List favorites in display order, including localized vocabulary.','Favorites',{query:v.page.extend({locale:v.locale.default('en')})})
route('get',s+'/favorites/{id}','readFavorite','Get an owner-scoped favorite membership.','Favorite')
route('post',s+'/favorites','addFavorite','Ensure vocabulary membership and return the existing or new favorite.','Favorite',{body:'NewFavorite'})
route('patch',s+'/favorites/{id}','orderFavorite','Change a favorite display position.','Favorite',{body:'FavoriteOrder'})
route('delete',s+'/favorites/{id}','removeFavorite','Ensure this membership is absent for the signed-in owner.',null,{status:204})
const document = {openapi:'3.1.0',info,servers:[{url:'/api/v1'}],paths,components:{ schemas,parameters:params,
  securitySchemes:{Access:{type:'apiKey',in:'cookie',name:'__Host-aac-access'}},
  responses:{...Object.fromEntries(Object.entries(errorCodes).map(([code,description]) =>
    ['Http'+code,{description,content:json(schema('Error'))}])),Error:{description:'400 invalid input, 401 expired session, 403 browser origin, 404 missing or inaccessible, 409 conflict, 413 body too large, 415 encoding, or 500 internal error. STALE_REVISION includes currentRevision.',content:json(schema('Error'))}}}}
const output = new URL('../../docs/openapi/aac.json',import.meta.url)
const formatted = JSON.stringify(document,null,2)+'\n'
if (process.argv.includes('--check')) {
  if ((await readFile(output,'utf8')).replaceAll('\r\n','\n') !== formatted) throw Error('AAC OpenAPI differs from generated contract')
} else await writeFile(output,formatted)
