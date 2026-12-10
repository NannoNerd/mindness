import { useState } from 'react'
import { normalizedSearch, type Patient } from './model'
import { Avatar, EmptyState, Icon, Loading } from './ui'

export function Patients({ patients, pending, error, open, retry }: {
  patients: Patient[]
  pending: boolean
  error: boolean
  open: (patient?: Patient) => void
  retry: () => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const query = normalizedSearch(search)
  const results = patients.filter((patient) => (
    (filter === 'all' || patient.active === (filter === 'active'))
    && [patient.name, patient.email, patient.phone].some((field) => field && normalizedSearch(field).includes(query))
  ))

  return (
    <>
      <div className="page-heading">
        <h1>Pacientes</h1>
        <button className="button button-primary" onClick={() => open()}><Icon name="plus-lg" /> Novo paciente</button>
      </div>
      <section className="card patients-card" aria-label="Cadastro de pacientes">
        <div className="patients-toolbar">
          <div className="field-with-icon search-field">
            <Icon name="search" />
            <input aria-label="Buscar pacientes" type="search" placeholder="Buscar por nome, e-mail ou telefone" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <select aria-label="Filtrar pacientes" value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">Todos os pacientes</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </select>
        </div>
        {error ? (
          <EmptyState icon="exclamation-circle" title="Não foi possível carregar os pacientes" action={<button className="button button-secondary" onClick={retry}>Tentar novamente</button>} />
        ) : pending && !patients.length ? (
          <Loading label="Carregando pacientes…" />
        ) : results.length ? (
          <>
            <div className="patient-columns" aria-hidden="true"><span>Paciente</span><span>Contato</span><span>Situação</span></div>
            <ul className="patients-list">
              {results.map((patient) => (
                <li key={patient.id}>
                  <button className="patient-row" onClick={() => open(patient)}>
                    <div className="person">
                      <Avatar name={patient.name} seed={patient.id} />
                      <strong>{patient.name}</strong>
                    </div>
                    <div className="patient-contact">
                      {patient.email && <span>{patient.email}</span>}
                      {patient.phone && <span>{patient.phone}</span>}
                      {!patient.email && !patient.phone && <span>—</span>}
                    </div>
                    <span className={`status ${patient.active ? 'status-completed' : 'status-inactive'}`}><span aria-hidden="true" />{patient.active ? 'Ativo' : 'Inativo'}</span>
                    <Icon name="chevron-right" className="row-arrow" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            icon="people"
            title={query || filter !== 'all' ? 'Nenhum paciente encontrado' : 'Nenhum paciente cadastrado'}
            copy={query || filter !== 'all' ? 'Tente outro termo ou filtro.' : 'Adicione um paciente para agendar a primeira sessão.'}
          />
        )}
      </section>
    </>
  )
}
