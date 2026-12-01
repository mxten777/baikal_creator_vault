import type { Ref } from 'react'
import { formatDate, formatDateTime } from '../../lib/format'
import { DERIVED_FROM_RELATION_TYPE } from '../../lib/graph'
import type { Asset, AssetRelation, Passport, Project } from '../../lib/types'

type PrintReportProps = {
  project: Project | null
  ready: boolean
  assets: Asset[]
  relations: AssetRelation[]
  passportsByAssetId: Map<string, Passport>
  assetNamesById: Map<string, string>
  coverUrl: string | undefined
  dateRef: Ref<HTMLTimeElement>
}

export default function PrintReport({
  project,
  ready,
  assets,
  relations,
  passportsByAssetId,
  assetNamesById,
  coverUrl,
  dateRef,
}: PrintReportProps) {
  const unknown = '알 수 없는 에셋'

  return (
    <article className="project-print-report" aria-label="소유자용 프로젝트 전체 보고서">
      {!ready || !project ? (
        <p>보고서를 인쇄할 수 없습니다. 조회와 저장 작업이 완료되었는지 작업공간에서 확인해 주세요.</p>
      ) : (
        <>
          <section className="print-cover">
            <p className="cover-brand">BAIKAL</p>
            <p className="cover-brand-sub">CREATOR VAULT</p>
            <div className="cover-rule" />
            {coverUrl && <img className="cover-image" src={coverUrl} alt="" />}
            <p className="cover-kind">Owner Report</p>
            <h1>{project.name}</h1>
            <ul className="cover-stats">
              <li><strong>{assets.length}</strong><span>등록 에셋</span></li>
              <li><strong>{relations.length}</strong><span>관계</span></li>
              <li><strong>{[...passportsByAssetId.values()].filter((passport) => passport.is_public).length}</strong><span>공개 Passport</span></li>
            </ul>
            <div className="cover-foot">
              <p>소유자용 전체 보고서 · 비공개 포함</p>
              <p>출력일: <time ref={dateRef}>{formatDateTime(new Date().toISOString())}</time></p>
              <p>진행 중인 프로젝트의 현재 저장 내용입니다. 각 에셋을 하나의 등록 항목으로 집계하며, 별도 버전 번호나 완성 여부를 추정하지 않습니다.</p>
            </div>
          </section>

          <section className="print-section">
            <h2>전체 에셋 목록</h2>
            {assets.length === 0 ? <p>아직 등록된 에셋이 없습니다.</p> : (
              <table>
                <thead><tr><th scope="col">항목</th><th scope="col">에셋 이름</th><th scope="col">유형</th><th scope="col">등록일</th></tr></thead>
                <tbody>
                  {assets.map((asset, index) => (
                    <tr key={asset.id}>
                      <td>{index + 1}</td><td>{asset.name}</td><td>{asset.asset_type}</td>
                      <td>{formatDateTime(asset.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="print-section">
            <h2>원작·파생 관계</h2>
            {relations.length === 0 ? <p>아직 등록된 관계가 없습니다.</p> : (
              <ul>
                {relations.map((relation) => (
                  <li key={relation.id} className="print-relation">
                    {relation.relation_type === DERIVED_FROM_RELATION_TYPE
                      ? <>원본: {assetNamesById.get(relation.to_asset_id) ?? unknown}<span className="arrow">→</span>파생: {assetNamesById.get(relation.from_asset_id) ?? unknown}</>
                      : <>{assetNamesById.get(relation.from_asset_id) ?? unknown}<span className="arrow">→</span>{assetNamesById.get(relation.to_asset_id) ?? unknown} (관계 유형: {relation.relation_type})</>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="print-section">
            <h2>버전별 제작자료·음원 정보와 Passport</h2>
            <p className="print-note">등록된 에셋 이름·유형·첨부 여부만 표시합니다. 재생시간·코덱 등 별도 저장되지 않은 음원 정보는 추정하지 않습니다.</p>
            {assets.map((asset, index) => {
              const passport = passportsByAssetId.get(asset.id)
              const sources = relations
                .filter((relation) => relation.relation_type === DERIVED_FROM_RELATION_TYPE && relation.from_asset_id === asset.id)
                .map((relation) => assetNamesById.get(relation.to_asset_id) ?? unknown)
              const derivatives = relations
                .filter((relation) => relation.relation_type === DERIVED_FROM_RELATION_TYPE && relation.to_asset_id === asset.id)
                .map((relation) => assetNamesById.get(relation.from_asset_id) ?? unknown)
              return (
                <article key={asset.id} className="print-asset">
                  <h3>{index + 1}. {asset.name}</h3>
                  <p className="print-asset-meta">등록일 {formatDate(asset.created_at)}</p>
                  <dl>
                    <div><dt>제작자료·음원 유형</dt><dd>{asset.asset_type}</dd></div>
                    <div><dt>파일 첨부</dt><dd>{asset.storage_path ? '첨부됨 (원본 파일 비공개)' : '첨부 파일 없음'}</dd></div>
                    <div><dt>원본</dt><dd>{sources.length ? sources.join(', ') : '원본 관계 미등록'}</dd></div>
                    <div><dt>파생</dt><dd>{derivatives.length ? derivatives.join(', ') : '파생 관계 미등록'}</dd></div>
                    <div><dt>Passport 공개 상태</dt><dd>{passport?.is_public ? '공개' : '비공개'}</dd></div>
                    <div className={(passport?.data.statement?.length ?? 0) > 160 ? 'wide' : undefined}><dt>창작자 설명</dt><dd>{passport?.data.statement || '작성된 창작자 설명이 없습니다.'}</dd></div>
                    <div className={(passport?.data.license?.length ?? 0) > 160 ? 'wide' : undefined}><dt>이용 조건</dt><dd>{passport?.data.license || '지정된 이용 조건이 없습니다.'}</dd></div>
                  </dl>
                </article>
              )
            })}
          </section>
        </>
      )}
    </article>
  )
}
