create trigger immutable_file before update on files for each row execute function immutable_proof_data();
