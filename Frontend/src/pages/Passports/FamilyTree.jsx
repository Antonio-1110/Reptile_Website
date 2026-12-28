import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getFamilyTree } from '../../api/keeperToolsApi';
import { sexLabel } from './passportFormat';

// The generations above the parents, as far as breeders recorded them: grandparents and
// great-grandparents, sire's side on top. Shown only when at least one grandparent is known.
const GENERATIONS = [
  ['grandparents', 2],
  ['greatGrandparents', 3],
];

function ancestorsAt(tree, depth) {
  let level = [tree];
  for (let step = 0; step < depth; step += 1) {
    level = level.flatMap((node) => [node?.sire ?? null, node?.dam ?? null]);
  }
  return level;
}

function Ancestor({ node, side }) {
  const { t } = useTranslation();
  const label = t(`familyTree.${side}`);
  if (!node) return <div className="family-node is-unknown"><span className="passport-label">{label}</span><span>{t('familyTree.unknown')}</span></div>;
  if (node.private) return <div className="family-node is-unknown"><span className="passport-label">{label}</span><span>{t('familyTree.private')}</span></div>;
  if (node.note !== undefined && !node.code) {
    return <div className="family-node"><span className="passport-label">{label}</span><span>{node.note}</span></div>;
  }
  return (
    <Link className="family-node is-linked" to={`/passports/${node.code}`}>
      <span className="passport-label">{label}</span>
      <strong>{node.name || node.code}</strong>
      <span className="passport-label">{sexLabel(t, node.sex)}{node.genetics ? ` · ${node.genetics}` : ''}</span>
    </Link>
  );
}

export default function FamilyTree({ code }) {
  const { t } = useTranslation();
  const [tree, setTree] = useState(null);

  useEffect(() => {
    let active = true;
    getFamilyTree(code).then((loaded) => active && setTree(loaded)).catch(() => {});
    return () => { active = false; };
  }, [code]);

  if (!tree || !ancestorsAt(tree, 2).some(Boolean)) return null;
  const columns = GENERATIONS.map(([key, depth]) => [key, ancestorsAt(tree, depth)])
    .filter(([key, nodes]) => key === 'grandparents' || nodes.some(Boolean));

  return (
    <div className="family-tree" aria-label={t('familyTree.title')}>
      <h3 className="family-tree-title">{t('familyTree.title')}</h3>
      <div className="family-tree-columns" style={{ '--generations': columns.length }}>
        {columns.map(([key, nodes]) => (
          <section key={key} className="family-generation" aria-label={t(`familyTree.${key}`)}>
            <h4>{t(`familyTree.${key}`)}</h4>
            <div className="family-generation-nodes" style={{ '--slots': nodes.length }}>
              {nodes.map((node, index) => <Ancestor key={index} node={node} side={index % 2 === 0 ? 'sire' : 'dam'} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
